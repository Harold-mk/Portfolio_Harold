package dev.harold.portfolio.core.media;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import dev.harold.portfolio.core.media.ImageTool.BrokenImageException;
import dev.harold.portfolio.core.media.ImageTool.Size;
import dev.harold.portfolio.core.media.RefusedFileException.Reason;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Médias (A-05, U-11). L'image reçue est contrôlée, refaite en plusieurs tailles, puis oubliée. */
@Service
public class Images {

    /** SEC-15 */
    static final long MOST_PIXELS = 40_000_000;
    /** Sans limite de hauteur : seule la largeur compte pour une version plus légère. */
    static final int ANY_HEIGHT = 100_000;

    private final JdbcClient database;
    private final FileStore files;
    private final ImageTool tool;
    private final Journal journal;
    private final SiteChanges changes;
    private final Clock clock;
    private final ObjectProvider<ImageUsers> users;

    Images(JdbcClient database, FileStore files, ImageTool tool, Journal journal, SiteChanges changes, Clock clock, ObjectProvider<ImageUsers> users) {
        this.database = database;
        this.files = files;
        this.tool = tool;
        this.journal = journal;
        this.changes = changes;
        this.clock = clock;
        this.users = users;
    }

    /** De la plus récente à la plus ancienne. */
    public List<Image> all() {
        return database.sql("select * from image order by created_at desc, id").query(Images::read).list();
    }

    public Optional<Image> find(UUID id) {
        return database.sql("select * from image where id = :id").param("id", id).query(Images::read).optional();
    }

    /** Les contenus qui montrent cette image. */
    public List<String> usesOf(UUID id) {
        return users.stream().flatMap(user -> user.imageUses().getOrDefault(id, List.of()).stream()).distinct().sorted().toList();
    }

    @Transactional
    public Image add(String name, InputStream content) throws IOException, RefusedFileException {
        Stored stored = store(content, FileNames.announces(name, FileNames.IMAGES));
        UUID id = UUID.randomUUID();
        database.sql("""
                        insert into image (id, name, file, width, height, weight, created_at, changed_at)
                        values (:id, :name, :file, :width, :height, :weight, :now, :now)
                        """)
                .param("id", id)
                .param("name", FileNames.clean(name))
                .param("file", stored.picture().file())
                .param("width", stored.picture().width())
                .param("height", stored.picture().height())
                .param("weight", stored.weight())
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
        return find(id).orElseThrow();
    }

    /** Change l'image partout où elle sert, aussitôt. Sa description reste. */
    @Transactional
    public Image replace(UUID id, String name, InputStream content, String device) throws IOException, RefusedFileException {
        Image old = find(id).orElseThrow();
        Stored stored = store(content, FileNames.announces(name, FileNames.IMAGES));
        database.sql("""
                        update image set name = :name, file = :file, width = :width, height = :height, weight = :weight, changed_at = :now
                         where id = :id
                        """)
                .param("id", id)
                .param("name", FileNames.clean(name))
                .param("file", stored.picture().file())
                .param("width", stored.picture().width())
                .param("height", stored.picture().height())
                .param("weight", stored.weight())
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
        deleteOnceSaved(old.picture());
        Image image = find(id).orElseThrow();
        journal.record(JournalAction.IMAGE_REPLACED, device, image.name());
        changes.record();
        return image;
    }

    @Transactional
    public Image setEnglish(UUID id, InputStream content, String device) throws IOException, RefusedFileException {
        Image image = find(id).orElseThrow();
        // La version anglaise est reçue sans nom : seul son contenu compte.
        Picture picture = store(content, true).picture();
        changeEnglish(image, picture, device);
        return find(id).orElseThrow();
    }

    @Transactional
    public Image removeEnglish(UUID id, String device) {
        Image image = find(id).orElseThrow();
        if (image.english() != null) {
            changeEnglish(image, null, device);
        }
        return find(id).orElseThrow();
    }

    @Transactional
    public Image describe(UUID id, String french, String english) {
        database.sql("update image set description_fr = :french, description_en = :english, changed_at = :now where id = :id")
                .param("id", id)
                .param("french", french.strip())
                .param("english", english.strip())
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
        changes.record();
        return find(id).orElseThrow();
    }

    /** @return les contenus qui l'utilisent. La liste est vide si l'image a été supprimée */
    @Transactional
    public List<String> delete(UUID id, String device) {
        Image image = find(id).orElseThrow();
        List<String> uses = usesOf(id);
        if (uses.isEmpty()) {
            database.sql("delete from image where id = :id").param("id", id).update();
            deleteOnceSaved(image.picture());
            if (image.english() != null) {
                deleteOnceSaved(image.english());
            }
            journal.record(JournalAction.IMAGE_DELETED, device, image.name());
        }
        return uses;
    }

    /** Le fichier d'une image connue de la base, dans une de ses tailles. */
    public Optional<Path> file(String asked) {
        return nameOf(asked).flatMap(this::stored);
    }

    /** SEC-13 : les noms des images des contenus en ligne, dans toutes leurs tailles. Un visiteur n'en voit pas d'autre. */
    public Set<String> onlineNames() {
        Set<UUID> online = users.stream().flatMap(user -> user.onlineImages().stream()).collect(Collectors.toSet());
        return all().stream().filter(image -> online.contains(image.id())).flatMap(Images::names).collect(Collectors.toSet());
    }

    /** Le fichier d'un nom choisi par le site, sans lire la base. Le nom doit venir d'ici, jamais d'une adresse reçue telle quelle. */
    public Optional<Path> stored(String name) {
        return Optional.of(files.resolve(name)).filter(Files::exists);
    }

    /** SEC-17 : le nom gardé par la base. Celui qui a été reçu ne sert qu'à le trouver, et ne mène jamais à un fichier. */
    private Optional<String> nameOf(String asked) {
        int dash = asked.lastIndexOf('-');
        if (dash < 0) {
            return Optional.empty();
        }
        return database.sql("select * from image where :file in (file, english_file)").param("file", asked.substring(0, dash))
                .query(Images::read).optional()
                .flatMap(image -> names(image).filter(asked::equals).findFirst());
    }

    private static Stream<String> names(Image image) {
        return Stream.of(image.picture(), image.english()).filter(Objects::nonNull).flatMap(picture -> picture.names().stream());
    }

    private void changeEnglish(Image image, Picture picture, String device) {
        database.sql("""
                        update image set english_file = :file, english_width = :width, english_height = :height, changed_at = :now
                         where id = :id
                        """)
                .param("id", image.id())
                .param("file", picture == null ? null : picture.file())
                .param("width", picture == null ? null : picture.width())
                .param("height", picture == null ? null : picture.height())
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
        if (image.english() != null) {
            deleteOnceSaved(image.english());
        }
        journal.record(JournalAction.IMAGE_REPLACED, device, image.name());
        changes.record();
    }

    private record Stored(Picture picture, long weight) {
    }

    /** Contrôle l'envoi, puis range ses nouvelles versions. Si une étape échoue, il ne reste aucun fichier. */
    private Stored store(InputStream content, boolean rightName) throws IOException, RefusedFileException {
        Path source = files.receive(content);
        var written = new ArrayList<Path>();
        try {
            if (!rightName) {
                throw new RefusedFileException(Reason.NOT_AN_IMAGE);
            }
            check(source);
            String file = files.newName();
            Path largest = Files.createTempFile(source.getParent(), "image-", ".tmp");
            written.add(largest);
            Size size = tool.rewrite(source, largest, Picture.LARGEST, Picture.LARGEST);
            var picture = new Picture(file, size.width(), size.height());
            long weight = Files.size(largest);
            keep(largest, picture.name(size.width()), written);
            for (int width : picture.widths()) {
                if (width < size.width()) {
                    Path lighter = Files.createTempFile(source.getParent(), "image-", ".tmp");
                    written.add(lighter);
                    tool.rewrite(source, lighter, width, ANY_HEIGHT);
                    keep(lighter, picture.name(width), written);
                }
            }
            deleteIfNotSaved(picture);
            return new Stored(picture, weight);
        } catch (BrokenImageException broken) {
            written.forEach(FileStore::deleteQuietly);
            throw new RefusedFileException(Reason.BROKEN_IMAGE);
        } catch (IOException | RuntimeException failure) {
            written.forEach(FileStore::deleteQuietly);
            throw failure;
        } finally {
            FileStore.deleteQuietly(source);
        }
    }

    private void keep(Path file, String name, List<Path> written) throws IOException {
        files.keep(file, name);
        written.remove(file);
        written.add(files.resolve(name));
    }

    /** SEC-14, SEC-15 : le format, puis la taille annoncée. L'image n'est pas encore ouverte. */
    private void check(Path source) throws IOException, RefusedFileException, BrokenImageException {
        ImageKind kind = ImageKind.of(source).orElseThrow(() -> new RefusedFileException(Reason.NOT_AN_IMAGE));
        long pixels = tool.measure(source, kind).pixels();
        if (pixels > MOST_PIXELS) {
            throw new RefusedFileException(Reason.TOO_MANY_PIXELS, pixels);
        }
    }

    /** L'ancien fichier part quand la base a vraiment changé : une panne ne laisse jamais une page sans image. */
    private void deleteOnceSaved(Picture picture) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                picture.names().forEach(files::delete);
            }
        });
    }

    private void deleteIfNotSaved(Picture picture) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    picture.names().forEach(files::delete);
                }
            }
        });
    }

    private static Image read(ResultSet row, int number) throws SQLException {
        String english = row.getString("english_file");
        return new Image(row.getObject("id", UUID.class), row.getString("name"), row.getLong("weight"),
                new Picture(row.getString("file"), row.getInt("width"), row.getInt("height")),
                english == null ? null : new Picture(english, row.getInt("english_width"), row.getInt("english_height")),
                row.getString("description_fr"), row.getString("description_en"));
    }
}

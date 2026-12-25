package dev.harold.portfolio.core.media;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;

/** SEC-17 : le dossier des fichiers. Le site choisit leur nom, et leur retire le droit de se lancer. */
@Component
class FileStore {

    static final long HEAVIEST = 10L * 1024 * 1024;

    /** Un nom reçu qui n'a pas cette forme n'est même pas cherché sur le disque. */
    private static final Pattern NAME = Pattern.compile("[0-9a-f]{32}(-\\d{2,4}\\.webp|\\.pdf|\\.jpg)");
    private static final String READ_ONLY_TO_THE_SITE = "rw-------";

    private final SecureRandom random = new SecureRandom();
    private final Path folder;

    FileStore(FileProperties properties) throws IOException {
        this.folder = Files.createDirectories(properties.folder().toAbsolutePath().normalize());
    }

    /** Un nom impossible à deviner, sans rapport avec le nom d'origine. */
    String newName() {
        byte[] name = new byte[16];
        random.nextBytes(name);
        return HexFormat.of().formatHex(name);
    }

    /** Reçoit un envoi dans un fichier provisoire, et s'arrête dès qu'il dépasse 10 Mo. */
    Path receive(InputStream content) throws IOException, RefusedFileException {
        Path file = Files.createTempFile(folder, "envoi-", ".tmp");
        try {
            long weight = copy(content, file);
            if (weight > HEAVIEST) {
                throw new RefusedFileException(RefusedFileException.Reason.TOO_HEAVY, weight);
            }
            return file;
        } catch (IOException | RefusedFileException | RuntimeException failure) {
            Files.deleteIfExists(file);
            throw failure;
        }
    }

    /** Un fichier provisoire, que « keep » range ou que l'appelant supprime. */
    Path temporary() throws IOException {
        return Files.createTempFile(folder, "image-", ".tmp");
    }

    /** Les noms des fichiers rangés de cette sorte, par exemple « .jpg ». */
    Stream<String> names(String kind) throws IOException {
        return Files.list(folder).map(file -> file.getFileName().toString()).filter(name -> name.endsWith(kind) && NAME.matcher(name).matches());
    }

    Path resolve(String name) {
        if (!NAME.matcher(name).matches()) {
            throw new IllegalArgumentException("Nom de fichier inattendu");
        }
        return folder.resolve(name);
    }

    /** Range un fichier contrôlé. Il apparaît d'un coup, jamais à moitié écrit. */
    void keep(Path file, String name) throws IOException {
        if (Files.getFileStore(file).supportsFileAttributeView("posix")) {
            Files.setPosixFilePermissions(file, PosixFilePermissions.fromString(READ_ONLY_TO_THE_SITE));
        }
        Files.move(file, resolve(name), StandardCopyOption.ATOMIC_MOVE);
    }

    void delete(String name) {
        deleteQuietly(resolve(name));
    }

    static void deleteQuietly(Path file) {
        try {
            Files.deleteIfExists(file);
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }

    /** Lit l'envoi jusqu'au bout pour en donner le poids, mais n'écrit plus rien au-delà de la limite. */
    private static long copy(InputStream content, Path file) throws IOException {
        long weight = 0;
        try (OutputStream output = Files.newOutputStream(file)) {
            byte[] piece = new byte[64 * 1024];
            for (int length = content.read(piece); length >= 0; length = content.read(piece)) {
                if (weight <= HEAVIEST) {
                    output.write(piece, 0, length);
                }
                weight += length;
            }
        }
        return weight;
    }
}

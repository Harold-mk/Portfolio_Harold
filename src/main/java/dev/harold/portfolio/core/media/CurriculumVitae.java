package dev.harold.portfolio.core.media;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Le CV en PDF (A-05). Le nouveau remplace l'ancien, sauf s'il est refusé (SEC-16). */
@Service
public class CurriculumVitae {

    /** @param weight poids en octets */
    public record Document(String name, long weight, Instant addedAt, Path file) {
    }

    private final JdbcClient database;
    private final FileStore files;
    private final PdfInspector inspector;
    private final Journal journal;
    private final SiteChanges changes;
    private final Clock clock;
    private final TransactionTemplate transaction;

    CurriculumVitae(JdbcClient database, FileStore files, PdfInspector inspector, Journal journal, SiteChanges changes, Clock clock,
                    TransactionTemplate transaction) {
        this.database = database;
        this.files = files;
        this.inspector = inspector;
        this.journal = journal;
        this.changes = changes;
        this.clock = clock;
        this.transaction = transaction;
    }

    public Optional<Document> current() {
        return database.sql("select * from cv").query((row, number) -> new Document(row.getString("name"), row.getLong("weight"),
                Dates.fromDatabase(row, "added_at"), files.resolve(row.getString("file")))).optional();
    }

    public Document replace(String name, InputStream content, String device) throws IOException, RefusedFileException {
        Path received = files.receive(content);
        String file = files.newName() + ".pdf";
        try {
            if (!FileNames.announces(name, FileNames.PDF)) {
                throw new RefusedFileException(RefusedFileException.Reason.NOT_A_PDF);
            }
            inspector.inspect(received);
            long weight = Files.size(received);
            Optional<Document> old = current();
            files.keep(received, file);
            transaction.executeWithoutResult(status -> save(FileNames.clean(name), file, weight, device));
            old.map(Document::file).ifPresent(FileStore::deleteQuietly);
            return current().orElseThrow();
        } catch (RuntimeException failure) {
            files.delete(file);
            throw failure;
        } finally {
            FileStore.deleteQuietly(received);
        }
    }

    private void save(String name, String file, long weight, String device) {
        database.sql("""
                        insert into cv (name, file, weight, added_at) values (:name, :file, :weight, :now)
                        on conflict (id) do update set name = excluded.name, file = excluded.file, weight = excluded.weight, added_at = excluded.added_at
                        """)
                .param("name", name)
                .param("file", file)
                .param("weight", weight)
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
        journal.record(JournalAction.CV_CHANGED, device, name);
        changes.record();
    }
}

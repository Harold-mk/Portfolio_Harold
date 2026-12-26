package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.time.Clock;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Les messages reçus, lus et suivis par Harold (U-12, V-08). */
@Service
@Transactional
public class Messages {

    /** Les quatre listes de l'écran. Un message archivé n'est que dans la dernière. */
    public enum Filter {
        ALL("not archived"),
        UNREAD("not archived and status = 'UNREAD'"),
        ANSWERED("not archived and status = 'ANSWERED'"),
        ARCHIVED("archived");

        private final String condition;

        Filter(String condition) {
            this.condition = condition;
        }
    }

    /** @param more il en reste d'autres, plus anciens */
    public record Listing(List<Message> messages, boolean more) {
    }

    private final JdbcClient database;
    private final Journal journal;
    private final Clock clock;

    Messages(JdbcClient database, Journal journal, Clock clock) {
        this.database = database;
        this.journal = journal;
        this.clock = clock;
    }

    /** Les plus récents d'abord. @param most combien en montrer */
    @Transactional(readOnly = true)
    public Listing list(Filter filter, int most) {
        List<Message> found = database.sql("select * from message where " + filter.condition + " order by received_at desc, id limit :limit")
                .param("limit", most + 1)
                .query(Message::read)
                .list();
        return new Listing(found.stream().limit(most).toList(), found.size() > most);
    }

    /** Aucun message reçu, même archivé. */
    public boolean isEmpty() {
        return database.sql("select not exists (select from message)").query(Boolean.class).single();
    }

    @Transactional(readOnly = true)
    public int unread() {
        return database.sql("select count(*) from message where " + Filter.UNREAD.condition).query(Integer.class).single();
    }

    /** Harold ouvre le message : il n'est plus « non lu ». */
    public Message open(UUID id) {
        database.sql("update message set status = 'READ' where id = :id and status = 'UNREAD'").param("id", id).update();
        return get(id);
    }

    /** V-08 : Harold répond depuis sa messagerie, puis le dit ici. */
    public Message markAsAnswered(UUID id, boolean answered) {
        database.sql("update message set status = :status where id = :id").param("status", (answered ? Message.Status.ANSWERED : Message.Status.READ).name())
                .param("id", id).update();
        return get(id);
    }

    public Message archive(UUID id, boolean archived) {
        database.sql("update message set archived = :archived where id = :id").param("archived", archived).param("id", id).update();
        return get(id);
    }

    /** V-07, V-08 : définitif. Ses e-mails en attente partent avec lui. Le journal ne dit pas de qui il venait. */
    public void delete(UUID id, String device) {
        if (database.sql("delete from message where id = :id").param("id", id).update() == 1) {
            journal.record(JournalAction.MESSAGE_DELETED, device);
        }
    }

    /** R-09 : un message s'efface 12 mois après son arrivée, quel que soit son statut. */
    public void forgetOld() {
        database.sql("delete from message where erase_at <= :now").param("now", Dates.toDatabase(clock.instant())).update();
    }

    private Message get(UUID id) {
        return database.sql("select * from message where id = :id").param("id", id).query(Message::read).optional().orElseThrow(NoSuchElementException::new);
    }
}

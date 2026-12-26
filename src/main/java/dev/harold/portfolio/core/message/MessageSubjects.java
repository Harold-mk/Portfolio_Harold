package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.RefusedChangeException.Reason;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Les objets du formulaire, dans l'ordre choisi par Harold (R-02). */
@Service
public class MessageSubjects {

    public static final int FEWEST = 3;
    public static final int MOST = 6;

    private static final RowMapper<MessageSubject> SUBJECT = (row, number) -> new MessageSubject(row.getObject("id", UUID.class),
            new Text(row.getString("name_fr"), row.getString("name_en")), row.getBoolean("other"));

    private final JdbcClient database;
    private final Journal journal;
    private final SiteChanges changes;

    MessageSubjects(JdbcClient database, Journal journal, SiteChanges changes) {
        this.database = database;
        this.journal = journal;
        this.changes = changes;
    }

    public List<MessageSubject> all() {
        return database.sql("select * from message_subject where position is not null order by position").query(SUBJECT).list();
    }

    /** Un objet du formulaire, même s'il vient d'être retiré : la page du visiteur était déjà ouverte. */
    Optional<MessageSubject> find(String id) {
        try {
            return database.sql("select * from message_subject where id = :id").param("id", UUID.fromString(id)).query(SUBJECT).optional();
        } catch (IllegalArgumentException unreadable) {
            return Optional.empty();
        }
    }

    /** Remplace la liste entière. « Autre » y reste, à la fin. Les messages déjà reçus ne changent pas. */
    @Transactional
    public List<MessageSubject> replace(List<MessageSubject> wanted, String device) {
        List<MessageSubject> current = all();
        MessageSubject other = current.stream().filter(MessageSubject::other).findFirst().orElseThrow();
        Set<UUID> known = current.stream().map(MessageSubject::id).collect(Collectors.toSet());
        var kept = new ArrayList<MessageSubject>();
        for (MessageSubject subject : wanted) {
            Text name = new Text(subject.name().fr().strip(), subject.name().en().strip());
            if (other.id().equals(subject.id())) {
                other = new MessageSubject(other.id(), name, true);
            } else {
                kept.add(new MessageSubject(known.remove(subject.id()) ? subject.id() : UUID.randomUUID(), name, false));
            }
        }
        kept.add(other);
        if (kept.size() < FEWEST || kept.size() > MOST) {
            throw new RefusedChangeException(kept.size() < FEWEST ? Reason.TOO_FEW_SUBJECTS : Reason.TOO_MANY_SUBJECTS);
        }
        if (kept.equals(current)) {
            return current;
        }
        database.sql("update message_subject set position = null").update();
        for (int i = 0; i < kept.size(); i++) {
            MessageSubject subject = kept.get(i);
            database.sql("""
                            insert into message_subject (id, name_fr, name_en, other, position) values (:id, :french, :english, :other, :position)
                            on conflict (id) do update set name_fr = excluded.name_fr, name_en = excluded.name_en, position = excluded.position
                            """)
                    .param("id", subject.id())
                    .param("french", subject.name().fr())
                    .param("english", subject.name().en())
                    .param("other", subject.other())
                    .param("position", i + 1)
                    .update();
        }
        journal.record(JournalAction.SETTINGS_CHANGED, device, "Objets du formulaire");
        changes.record();
        return kept;
    }
}

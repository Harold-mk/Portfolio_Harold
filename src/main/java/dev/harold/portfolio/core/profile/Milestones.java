package dev.harold.portfolio.core.profile;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.MissingTextsException;
import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Expériences et formations (A-03). En ligne, un changement enregistré est aussitôt sur le site. */
@Service
public class Milestones {

    private final JdbcClient database;
    private final Journal journal;
    private final SiteChanges changes;
    private final Clock clock;

    Milestones(JdbcClient database, Journal journal, SiteChanges changes, Clock clock) {
        this.database = database;
        this.journal = journal;
        this.changes = changes;
        this.clock = clock;
    }

    /** De la plus récente à la plus ancienne. Un brouillon encore sans date est en tête, une ligne en ligne sans date n'existe pas. */
    public List<Milestone> all() {
        return database.sql("select * from milestone order by start_month = '' desc, start_month desc, created_at desc").query(Milestones::read).list();
    }

    /** Ce que voient les visiteurs. */
    public List<Milestone> online() {
        return all().stream().filter(Milestone::online).toList();
    }

    /** Ajoute une ligne, ou change celle qui a le même identifiant. En ligne, elle doit être complète dans les deux langues (V-11). */
    @Transactional
    public Milestone save(Milestone milestone, String device) {
        check(milestone);
        Milestone old = milestone.id() == null ? null : lock(milestone.id());
        Milestone saved = old == null ? milestone.withId(UUID.randomUUID()) : milestone;
        write(saved);
        if (saved.online()) {
            journal.record(old == null || !old.online() ? JournalAction.CONTENT_PUBLISHED : JournalAction.CONTENT_UPDATED, device, saved.title().fr());
        } else if (old != null && old.online()) {
            journal.record(JournalAction.CONTENT_WITHDRAWN, device, saved.title().fr());
        }
        if (saved.online() || old != null && old.online()) {
            changes.record();
        }
        return saved;
    }

    /** V-13 : elle redevient un brouillon. */
    @Transactional
    public void withdraw(UUID id, String device) {
        Milestone old = lock(id);
        if (old.online()) {
            write(old.withOnline(false));
            journal.record(JournalAction.CONTENT_WITHDRAWN, device, old.title().fr());
            changes.record();
        }
    }

    /** V-07 : définitif. */
    @Transactional
    public void delete(UUID id, String device) {
        Milestone old = lock(id);
        database.sql("delete from milestone where id = :id").param("id", id).update();
        journal.record(JournalAction.CONTENT_DELETED, device, old.title().fr());
        if (old.online()) {
            changes.record();
        }
    }

    private static void check(Milestone milestone) {
        var missing = new ArrayList<MissingText>();
        if (milestone.online()) {
            MissingText.check(missing, "title", milestone.title());
            MissingText.check(missing, "description", milestone.description());
            checkFilled(missing, "organisation", milestone.organisation());
            checkFilled(missing, "start", milestone.start());
        } else {
            checkFilled(missing, "title", milestone.title().fr());
        }
        if (!missing.isEmpty()) {
            throw new MissingTextsException(missing);
        }
        if (!milestone.end().isEmpty() && milestone.end().compareTo(milestone.start()) < 0) {
            throw new RefusedChangeException(RefusedChangeException.Reason.END_BEFORE_START);
        }
    }

    private static void checkFilled(List<MissingText> missing, String field, String text) {
        if (text.isEmpty()) {
            missing.add(new MissingText(field, Language.FRENCH));
        }
    }

    private Milestone lock(UUID id) {
        return database.sql("select * from milestone where id = :id for update").param("id", id).query(Milestones::read).optional().orElseThrow();
    }

    private void write(Milestone milestone) {
        database.sql("""
                        insert into milestone (id, kind, title_fr, title_en, description_fr, description_en, organisation, city, start_month, end_month,
                                               online, created_at)
                        values (:id, :kind, :titleFr, :titleEn, :descriptionFr, :descriptionEn, :organisation, :city, :start, :end, :online, :now)
                        on conflict (id) do update
                           set kind = :kind, title_fr = :titleFr, title_en = :titleEn, description_fr = :descriptionFr, description_en = :descriptionEn,
                               organisation = :organisation, city = :city, start_month = :start, end_month = :end, online = :online
                        """)
                .param("id", milestone.id())
                .param("kind", milestone.kind().name())
                .param("titleFr", milestone.title().fr())
                .param("titleEn", milestone.title().en())
                .param("descriptionFr", milestone.description().fr())
                .param("descriptionEn", milestone.description().en())
                .param("organisation", milestone.organisation())
                .param("city", milestone.city())
                .param("start", milestone.start())
                .param("end", milestone.end())
                .param("online", milestone.online())
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
    }

    private static Milestone read(ResultSet row, int number) throws SQLException {
        return new Milestone(row.getObject("id", UUID.class), Milestone.Kind.valueOf(row.getString("kind")),
                new Text(row.getString("title_fr"), row.getString("title_en")), new Text(row.getString("description_fr"), row.getString("description_en")),
                row.getString("organisation"), row.getString("city"), row.getString("start_month"), row.getString("end_month"), row.getBoolean("online"));
    }
}

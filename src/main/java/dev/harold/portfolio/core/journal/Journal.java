package dev.harold.portfolio.core.journal;

import dev.harold.portfolio.core.Dates;
import java.time.Clock;
import java.time.Instant;
import java.time.Period;
import java.time.ZoneOffset;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** SEC-29 : une ligne par action, avec l'appareil et la date. Ni mot de passe, ni code, ni adresse de connexion. */
@Component
public class Journal {

    private static final Period KEPT = Period.ofMonths(12);

    private final JdbcClient database;
    private final Clock clock;

    Journal(JdbcClient database, Clock clock) {
        this.database = database;
        this.clock = clock;
    }

    public void record(JournalAction action, String device) {
        record(action, device, null);
    }

    /** @param subject le contenu concerné, par son nom */
    public void record(JournalAction action, String device, String subject) {
        database.sql("insert into journal (happened_at, action, device, subject) values (:now, :action, :device, :subject)")
                .param("now", Dates.toDatabase(clock.instant()))
                .param("action", action.name())
                .param("device", device)
                .param("subject", subject)
                .update();
    }

    /** Ajoute un à la dernière ligne semblable, si elle est récente : un robot ne remplit pas le disque. */
    public void recordAgain(JournalAction action, String device, Instant since) {
        int updated = database.sql("""
                        update journal set times = times + 1
                         where id = (select max(id) from journal
                                      where action = :action and device is not distinct from :device and happened_at >= :since)
                        """)
                .param("action", action.name())
                .param("device", device)
                .param("since", Dates.toDatabase(since))
                .update();
        if (updated == 0) {
            record(action, device);
        }
    }

    public boolean hasHappenedSince(JournalAction action, Instant since) {
        return database.sql("select exists (select 1 from journal where action = :action and happened_at >= :since)")
                .param("action", action.name())
                .param("since", Dates.toDatabase(since))
                .query(Boolean.class)
                .single();
    }

    /** R-23 : une ligne de plus de 12 mois disparaît. */
    public void forgetOldLines() {
        Instant limit = clock.instant().atOffset(ZoneOffset.UTC).minus(KEPT).toInstant();
        database.sql("delete from journal where happened_at < :limit").param("limit", Dates.toDatabase(limit)).update();
    }
}

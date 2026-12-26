package dev.harold.portfolio.core.backup;

import dev.harold.portfolio.core.Dates;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** U-15 : la dernière copie arrivée à l'extérieur. Une copie qui n'est pas sortie n'est pas une copie réussie. */
@Component
public class Backups {

    /** Une nuit, plus deux heures pour les essais suivants (SEC-30). */
    static final Duration LATEST = Duration.ofHours(26);

    /**
     * @param finishedAt la dernière copie réussie, ou rien avant la première
     * @param weight     son poids, en octets
     * @param missed     aucune copie n'a réussi depuis 26 heures
     */
    public record Status(Instant finishedAt, long weight, boolean missed) {
    }

    private final JdbcClient database;
    private final Clock clock;

    Backups(JdbcClient database, Clock clock) {
        this.database = database;
        this.clock = clock;
    }

    public Status status() {
        return database.sql("""
                        select last.finished_at, coalesce(last.weight, 0) as weight, coalesce(last.finished_at, start.at) <= :limit as missed
                          from backup_start start left join (select * from backup_copy order by finished_at desc limit 1) last on true
                        """)
                .param("limit", Dates.toDatabase(clock.instant().minus(LATEST)))
                .query((row, number) -> new Status(Dates.fromDatabase(row, "finished_at"), row.getLong("weight"), row.getBoolean("missed")))
                .single();
    }
}

package dev.harold.portfolio.core.page;

import dev.harold.portfolio.core.Dates;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Le moment où chaque page en ligne a changé pour la dernière fois (Q-05). */
@Service
public class PageDates {

    private record Change(String fingerprint, Instant changedAt) {
    }

    private final JdbcClient database;
    private final Clock clock;

    PageDates(JdbcClient database, Clock clock) {
        this.database = database;
        this.clock = clock;
    }

    /**
     * Une page retirée est oubliée : si elle revient, elle est nouvelle.
     * Les pages se préparent juste après l'enregistrement d'un changement : ces dates ont donc leur propre transaction.
     *
     * @param contents ce que dit chaque page en ligne, selon son adresse
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Map<String, Instant> follow(Map<String, String> contents) {
        Instant now = clock.instant().truncatedTo(ChronoUnit.SECONDS);
        var known = new HashMap<String, Change>();
        database.sql("select path, fingerprint, changed_at from page_change")
                .query(row -> {
                    known.put(row.getString("path"), new Change(row.getString("fingerprint"), Dates.fromDatabase(row, "changed_at")));
                });
        var dates = new HashMap<String, Instant>();
        contents.forEach((path, content) -> {
            String fingerprint = fingerprint(content);
            Change last = known.remove(path);
            if (last != null && last.fingerprint().equals(fingerprint)) {
                dates.put(path, last.changedAt());
                return;
            }
            database.sql("""
                            insert into page_change (path, fingerprint, changed_at) values (:path, :fingerprint, :now)
                            on conflict (path) do update set fingerprint = :fingerprint, changed_at = :now
                            """)
                    .param("path", path).param("fingerprint", fingerprint).param("now", Dates.toDatabase(now)).update();
            dates.put(path, now);
        });
        known.keySet().forEach(path -> database.sql("delete from page_change where path = :path").param("path", path).update());
        return dates;
    }

    private static String fingerprint(String content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}

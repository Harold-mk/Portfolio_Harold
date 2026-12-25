package dev.harold.portfolio.core.access;

import dev.harold.portfolio.core.Dates;
import java.time.Clock;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * SEC-03 : les appareils reconnus. Ils ne sont dispensés de rien : le mot de passe et le code restent demandés.
 * Seul leur compteur d'échecs est à part. Méthode de l'OWASP : « Slow Down Online Guessing Attacks with Device Cookies ».
 */
@Repository
class KnownDevices {

    private final JdbcClient database;
    private final Clock clock;

    KnownDevices(JdbcClient database, Clock clock) {
        this.database = database;
        this.clock = clock;
    }

    Optional<UUID> find(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        return database.sql("select id from known_device where token_digest = :digest and recognized_until > :now")
                .param("digest", Digests.sha256(token))
                .param("now", Dates.toDatabase(clock.instant()))
                .query(UUID.class)
                .optional();
    }

    /** @return le jeton à garder dans le cookie de l'appareil */
    String add(String name) {
        database.sql("delete from known_device where recognized_until <= :now").param("now", Dates.toDatabase(clock.instant())).update();
        String token = Digests.newToken();
        UUID id = UUID.randomUUID();
        database.sql("insert into known_device (id, token_digest, name, recognized_until) values (:id, :digest, :name, :until)")
                .param("id", id)
                .param("digest", Digests.sha256(token))
                .param("name", name)
                .param("until", Dates.toDatabase(clock.instant().plus(Visitor.RECOGNIZED_FOR)))
                .update();
        database.sql("insert into attempt_counter (device_id) values (:id)").param("id", id).update();
        return token;
    }

    void renew(UUID id, String name) {
        database.sql("update known_device set recognized_until = :until, name = :name where id = :id")
                .param("until", Dates.toDatabase(clock.instant().plus(Visitor.RECOGNIZED_FOR)))
                .param("name", name)
                .param("id", id)
                .update();
    }

    void forgetAll() {
        database.sql("delete from known_device").update();
    }
}

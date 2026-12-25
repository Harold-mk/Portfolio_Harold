package dev.harold.portfolio.core.access;

import dev.harold.portfolio.core.Dates;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * V-04, SEC-03 : cinq essais faux ferment l'accès pendant 15 minutes. Un compteur par appareil reconnu,
 * et un seul pour tous les inconnus (appareil null).
 *
 * <p>Un essai est réservé avant toute vérification, puis rendu s'il était juste. Cent essais lancés
 * au même instant ne passent donc pas mieux que cinq essais l'un après l'autre.
 */
@Repository
class AttemptCounter {

    static final int MAXIMUM = 5;
    static final Duration BLOCK = Duration.ofMinutes(15);

    /** @param blockedUntil null tant qu'il reste des essais */
    record Failure(int remaining, Instant blockedUntil) {
    }

    private final JdbcClient database;
    private final Clock clock;

    AttemptCounter(JdbcClient database, Clock clock) {
        this.database = database;
        this.clock = clock;
    }

    /** @return la fin du blocage si l'essai est refusé d'avance, même avec le bon mot de passe */
    Optional<Instant> reserve(UUID device) {
        Instant now = clock.instant();
        // Un échec s'oublie après 15 minutes sans nouvel essai : c'est plus long que d'attendre la fin d'un blocage.
        int reserved = database.sql("""
                        update attempt_counter
                           set failures = case when blocked_until is not null or last_attempt_at <= :forgotten then 1 else failures + 1 end,
                               blocked_until = null, last_attempt_at = :now
                         where device_id is not distinct from cast(:device as uuid)
                           and (blocked_until <= :now or (blocked_until is null and (failures < :maximum or last_attempt_at <= :forgotten)))
                        """)
                .param("forgotten", Dates.toDatabase(now.minus(BLOCK)))
                .param("now", Dates.toDatabase(now))
                .param("device", device)
                .param("maximum", MAXIMUM)
                .update();
        if (reserved == 1) {
            return Optional.empty();
        }
        return Optional.of(database.sql("select blocked_until from attempt_counter where device_id is not distinct from cast(:device as uuid)")
                .param("device", device)
                .query((row, number) -> Optional.ofNullable(Dates.fromDatabase(row, "blocked_until")))
                .single()
                .orElse(now.plus(BLOCK)));
    }

    /** L'essai réservé était faux. Le cinquième ferme l'accès. */
    Failure fail(UUID device) {
        return database.sql("""
                        update attempt_counter set blocked_until = case when failures >= :maximum then cast(:end as timestamptz) end
                         where device_id is not distinct from cast(:device as uuid)
                        returning failures, blocked_until
                        """)
                .param("maximum", MAXIMUM)
                .param("end", Dates.toDatabase(clock.instant().plus(BLOCK)))
                .param("device", device)
                .query((row, number) -> new Failure(Math.max(0, MAXIMUM - row.getInt("failures")), Dates.fromDatabase(row, "blocked_until")))
                .single();
    }

    /** L'essai réservé était juste. Les échecs d'avant restent : le mot de passe seul ne les efface pas. */
    void giveBack(UUID device) {
        database.sql("update attempt_counter set failures = greatest(failures - 1, 0) where device_id is not distinct from cast(:device as uuid)")
                .param("device", device)
                .update();
    }

    /** L'appareil vient d'entrer avec le mot de passe et un code. */
    void clear(UUID device) {
        database.sql("update attempt_counter set failures = 0, blocked_until = null where device_id = :device").param("device", device).update();
    }

    /** Le lien du serveur rétablit l'accès : personne ne reste bloqué. */
    void clearUnknownDevices() {
        database.sql("update attempt_counter set failures = 0, blocked_until = null where device_id is null").update();
    }
}

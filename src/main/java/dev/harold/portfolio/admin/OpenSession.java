package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.SignIn;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** Une session de l'administration, gardée en mémoire : un redémarrage du site la ferme. */
final class OpenSession {

    /** SEC-04 */
    static final Duration INACTIVITY = Duration.ofMinutes(30);
    static final Duration LONGEST = Duration.ofHours(12);

    /** Pourquoi une session s'est fermée sans que Harold le demande. */
    enum Closing { INACTIVITY, TOO_LONG, ACCESS_CHANGED }

    /** Valeur du compte à l'ouverture. Elle est absente pendant les trois écrans du lien, avant que le compte existe. */
    private final UUID stamp;
    private final Instant openedAt;
    private volatile Instant lastActivity;
    private volatile boolean closed;

    OpenSession(UUID stamp, Instant now) {
        this.stamp = stamp;
        this.openedAt = now;
        this.lastActivity = now;
    }

    UUID stamp() {
        return stamp;
    }

    void touch(Instant now) {
        lastActivity = now;
    }

    /** Pourquoi cette session doit se fermer, si elle le doit (SEC-04). */
    Optional<Closing> closing(Instant now, SignIn signIn) {
        if (!now.isBefore(endsAt())) {
            return Optional.of(Closing.TOO_LONG);
        }
        if (!now.isBefore(inactiveAt())) {
            return Optional.of(Closing.INACTIVITY);
        }
        boolean isOver = stamp == null ? signIn.hasClosedSince(openedAt) : !signIn.isCurrent(stamp);
        return isOver ? Optional.of(Closing.ACCESS_CHANGED) : Optional.empty();
    }

    /** Harold s'est déconnecté, ou une autre session remplace celle-ci. Umami, qui la connaît encore, se ferme aussi. */
    void close() {
        closed = true;
    }

    boolean isClosed() {
        return closed;
    }

    Instant inactiveAt() {
        return lastActivity.plus(INACTIVITY);
    }

    Instant endsAt() {
        return openedAt.plus(LONGEST);
    }
}

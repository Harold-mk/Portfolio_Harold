package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.SignIn;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * Ouvre Umami à la session d'administration de Harold, et à elle seule (SEC-19). Un passe dure 30 secondes et ne sert qu'une fois.
 * La clé qu'il donne ne vaut plus rien dès que la session se ferme. Tout reste en mémoire : un redémarrage du site ferme aussi Umami.
 */
@Component
class VisitsDoor {

    static final Duration PASS_VALID_FOR = Duration.ofSeconds(30);
    private static final int LENGTH = 32;

    private record Pass(OpenSession session, Instant expiresAt) {
    }

    private final SignIn signIn;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Pass> passes = new HashMap<>();
    private final Map<String, OpenSession> keys = new HashMap<>();

    VisitsDoor(SignIn signIn, Clock clock) {
        this.signIn = signIn;
        this.clock = clock;
    }

    synchronized String newPass(OpenSession session) {
        passes.values().removeIf(this::isOver);
        String pass = secret();
        passes.put(pass, new Pass(session, clock.instant().plus(PASS_VALID_FOR)));
        return pass;
    }

    /** @return la clé que gardera le navigateur, si ce passe est bon */
    synchronized Optional<String> enter(String pass) {
        Pass given = passes.remove(pass);
        if (given == null || isOver(given)) {
            return Optional.empty();
        }
        keys.values().removeIf(session -> !isOpen(session));
        String key = secret();
        keys.put(key, given.session());
        return Optional.of(key);
    }

    /** Demandé avant chaque page d'Umami. Cela ne compte pas comme une activité : la session se ferme quand même après 30 minutes (SEC-04). */
    synchronized boolean isOpen(String key) {
        OpenSession session = keys.get(key);
        return session != null && isOpen(session);
    }

    private boolean isOver(Pass pass) {
        return !clock.instant().isBefore(pass.expiresAt()) || !isOpen(pass.session());
    }

    private boolean isOpen(OpenSession session) {
        return !session.isClosed() && session.closing(clock.instant(), signIn).isEmpty();
    }

    private String secret() {
        byte[] bytes = new byte[LENGTH];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}

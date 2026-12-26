package dev.harold.portfolio.core.alert;

import dev.harold.portfolio.core.Language;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Un e-mail à envoyer.
 *
 * @param message   le message reçu dont il parle, ou rien : supprimé, ce message l'emporte avec lui
 * @param expiresAt le moment où il n'a plus de sens, ou rien : il est alors retenté sans fin
 */
public record OutgoingEmail(Kind kind, String recipient, Language language, String subject, List<String> paragraphs, UUID message, Instant expiresAt) {

    /** Chacun a son gabarit. */
    public enum Kind {
        /** Pour Harold : ce qui s'est passé, sans aucun lien. */
        ALERT,
        /** Pour un visiteur : une réponse automatique (SEC-12). */
        ACKNOWLEDGEMENT
    }

    public static OutgoingEmail alert(String recipient, String subject, String... paragraphs) {
        return new OutgoingEmail(Kind.ALERT, recipient, Language.FRENCH, subject, List.of(paragraphs), null, null);
    }

    public OutgoingEmail about(UUID message) {
        return new OutgoingEmail(kind, recipient, language, subject, paragraphs, message, expiresAt);
    }
}

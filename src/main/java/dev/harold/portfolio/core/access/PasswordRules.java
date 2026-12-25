package dev.harold.portfolio.core.access;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.LongBuffer;
import java.text.Normalizer;
import java.util.Locale;
import java.util.Optional;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/** SEC-01 : 15 caractères au moins, et absent de la liste des mots de passe volés, gardée sur le serveur. */
@Component
class PasswordRules {

    static final int MINIMUM = 15;

    /** Empreintes triées, fabriquées par tools/stolen-passwords/build.mjs. */
    private final LongBuffer stolen;

    PasswordRules() {
        try (InputStream file = new ClassPathResource("stolen-passwords/digests.bin").getInputStream()) {
            stolen = ByteBuffer.wrap(file.readAllBytes()).asLongBuffer();
        } catch (IOException failure) {
            throw new UncheckedIOException("La liste des mots de passe volés est illisible", failure);
        }
    }

    Optional<PasswordProblem> problemWith(String password) {
        String normalized = normalize(password);
        int length = normalized.codePointCount(0, normalized.length());
        if (length < MINIMUM) {
            return Optional.of(new PasswordProblem.TooShort(MINIMUM - length));
        }
        return isStolen(normalized) ? Optional.of(new PasswordProblem.Stolen()) : Optional.empty();
    }

    /** Une lettre accentuée s'écrit de deux façons selon l'appareil : une seule est gardée. */
    static String normalize(String password) {
        return Normalizer.normalize(password, Normalizer.Form.NFKC);
    }

    private boolean isStolen(String password) {
        long wanted = digest(password.toLowerCase(Locale.ROOT));
        int low = 0;
        int high = stolen.limit() - 1;
        while (low <= high) {
            int middle = (low + high) >>> 1;
            int order = Long.compareUnsigned(stolen.get(middle), wanted);
            if (order == 0) {
                return true;
            } else if (order < 0) {
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }
        return false;
    }

    private static long digest(String text) {
        return ByteBuffer.wrap(Digests.sha256(text)).getLong();
    }
}

package dev.harold.portfolio.core.access;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import java.security.InvalidKeyException;
import java.time.Instant;
import java.util.OptionalLong;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/** A-02 : les codes à six chiffres de l'application, qui changent toutes les 30 secondes. */
@Component
class AppCodes {

    private static final long STEP_SECONDS = 30;

    private final TimeBasedOneTimePasswordGenerator generator = new TimeBasedOneTimePasswordGenerator();

    /**
     * Trouve la demi-minute à laquelle appartient un code. La précédente et la suivante sont acceptées :
     * l'horloge d'un téléphone n'est jamais tout à fait juste.
     */
    OptionalLong stepOf(String code, AppKey key, Instant now) {
        if (!code.matches("[0-9]{6}")) {
            return OptionalLong.empty();
        }
        var secret = new SecretKeySpec(key.bytes(), generator.getAlgorithm());
        long current = now.getEpochSecond() / STEP_SECONDS;
        try {
            for (long step = current - 1; step <= current + 1; step++) {
                if (generator.validateOneTimePassword(secret, Instant.ofEpochSecond(step * STEP_SECONDS), code)) {
                    return OptionalLong.of(step);
                }
            }
        } catch (InvalidKeyException failure) {
            throw new IllegalStateException("La clé de l'application de codes est illisible", failure);
        }
        return OptionalLong.empty();
    }
}

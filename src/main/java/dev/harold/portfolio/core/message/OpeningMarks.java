package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.access.KeyedDigests;
import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * La marque que porte chaque page Contact : l'heure de son ouverture et un nombre au hasard, signés par le site.
 * Elle prouve le délai minimal sans JavaScript ni cookie (SEC-11), et fait reconnaître un envoi répété.
 */
@Component
class OpeningMarks {

    /** @param number propre à cette ouverture */
    record Opening(Instant at, byte[] number) {
    }

    private static final String USE = "contact-opening";
    private static final int NUMBER = 16;
    private static final int CONTENT = Long.BYTES + NUMBER;
    /** Le nombre de signes d'une marque, écrite en base 64. */
    static final int LENGTH = ((CONTENT + KeyedDigests.LENGTH) * 4 + 2) / 3;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final KeyedDigests digests;
    private final Clock clock;

    OpeningMarks(KeyedDigests digests, Clock clock) {
        this.digests = digests;
        this.clock = clock;
    }

    String create() {
        byte[] number = new byte[NUMBER];
        RANDOM.nextBytes(number);
        byte[] content = ByteBuffer.allocate(CONTENT).putLong(clock.millis()).put(number).array();
        byte[] mark = ByteBuffer.allocate(CONTENT + KeyedDigests.LENGTH).put(content).put(digests.of(USE, content)).array();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(mark);
    }

    /** @return rien si le site n'a pas écrit cette marque */
    Optional<Opening> read(String mark) {
        byte[] bytes;
        try {
            bytes = Base64.getUrlDecoder().decode(mark == null ? "" : mark);
        } catch (IllegalArgumentException unreadable) {
            return Optional.empty();
        }
        if (bytes.length != CONTENT + KeyedDigests.LENGTH) {
            return Optional.empty();
        }
        byte[] content = Arrays.copyOf(bytes, CONTENT);
        if (!MessageDigest.isEqual(digests.of(USE, content), Arrays.copyOfRange(bytes, CONTENT, bytes.length))) {
            return Optional.empty();
        }
        var reader = ByteBuffer.wrap(content);
        Instant at = Instant.ofEpochMilli(reader.getLong());
        byte[] number = new byte[NUMBER];
        reader.get(number);
        return Optional.of(new Opening(at, number));
    }
}

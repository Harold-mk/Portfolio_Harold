package dev.harold.portfolio.core.access;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/**
 * Empreintes faites avec la clé du site, qui n'est pas dans la base. Une copie de la base ne permet donc
 * ni de retrouver une adresse en les essayant toutes, ni d'imiter une marque du site.
 */
@Component
public class KeyedDigests {

    private static final String ALGORITHM = "HmacSHA256";
    public static final int LENGTH = 32;

    private final AccessKey key;

    KeyedDigests(AccessKey key) {
        this.key = key;
    }

    /** @param use ce à quoi sert l'empreinte : chaque emploi a sa propre clé, tirée de celle du site */
    public byte[] of(String use, byte[] content) {
        return digest(digest(key.bytes(), use.getBytes(StandardCharsets.UTF_8)), content);
    }

    private static byte[] digest(byte[] key, byte[] content) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(new SecretKeySpec(key, ALGORITHM));
            return mac.doFinal(content);
        } catch (GeneralSecurityException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}

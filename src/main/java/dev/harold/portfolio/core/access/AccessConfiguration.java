package dev.harold.portfolio.core.access;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.encrypt.AesBytesEncryptor;
import org.springframework.security.crypto.encrypt.AesBytesEncryptor.CipherAlgorithm;
import org.springframework.security.crypto.encrypt.BytesEncryptor;
import org.springframework.security.crypto.keygen.KeyGenerators;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration(proxyBeanMethods = false)
class AccessConfiguration {

    private static final int KEY_BYTES = 32;

    /** SEC-02 : Argon2id avec 19 Mo de mémoire et deux passages. Spring Security en prend 16 par défaut, trop peu. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return new Argon2PasswordEncoder(16, 32, 1, 19 * 1024, 2);
    }

    @Bean
    AccessKey accessKey(AccessProperties properties) throws IOException {
        Path file = properties.keyFile();
        if (!Files.exists(file) && properties.createKey()) {
            create(file);
        }
        if (!Files.exists(file)) {
            throw new IllegalStateException("La clé de chiffrement est absente : " + file
                    + ". Sans elle, le code de l'application ne peut plus être vérifié.");
        }
        byte[] key = Base64.getDecoder().decode(Files.readString(file).strip());
        if (key.length != KEY_BYTES) {
            throw new IllegalStateException("La clé de chiffrement doit compter " + KEY_BYTES + " octets : " + file);
        }
        return new AccessKey(key);
    }

    /** SEC-02 : chiffre la clé de l'application de codes (AES-256-GCM). */
    @Bean
    BytesEncryptor appKeyEncryptor(AccessKey key) {
        return new AesBytesEncryptor(new SecretKeySpec(key.bytes(), "AES"), KeyGenerators.secureRandom(16), CipherAlgorithm.GCM);
    }

    private static void create(Path file) throws IOException {
        byte[] key = new byte[KEY_BYTES];
        new SecureRandom().nextBytes(key);
        Files.createDirectories(file.toAbsolutePath().getParent());
        Files.writeString(file, Base64.getEncoder().encodeToString(key), StandardOpenOption.CREATE_NEW);
        if (Files.getFileStore(file).supportsFileAttributeView("posix")) {
            Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-------"));
        }
    }
}

package dev.harold.portfolio.core.access;

import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.OptionalLong;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/** Prépare un mot de passe, un téléphone et des codes de secours, avant de les enregistrer. */
@Service
public class AccessSecrets {

    /** Un mot de passe accepté, déjà haché : le texte saisi n'est gardé nulle part. */
    public record HashedPassword(String hash) {

        @Override
        public String toString() {
            return "HashedPassword";
        }
    }

    private final PasswordRules rules;
    private final PasswordEncoder encoder;
    private final AppCodes appCodes;
    private final Clock clock;

    AccessSecrets(PasswordRules rules, PasswordEncoder encoder, AppCodes appCodes, Clock clock) {
        this.rules = rules;
        this.encoder = encoder;
        this.appCodes = appCodes;
        this.clock = clock;
    }

    /** SEC-01 : ce qui empêche d'accepter ce mot de passe, s'il y a quelque chose. */
    public Optional<PasswordProblem> problemWith(String password) {
        return rules.problemWith(password);
    }

    public HashedPassword hash(String password) {
        if (problemWith(password).isPresent()) {
            throw new IllegalArgumentException("Ce mot de passe est refusé (SEC-01)");
        }
        return new HashedPassword(encoder.encode(PasswordRules.normalize(password)));
    }

    /** Vérifie que le téléphone donne bien les codes de cette clé. @return la demi-minute du code, qui ne pourra plus servir */
    public OptionalLong checkFirstCode(AppKey key, String code) {
        return appCodes.stepOf(code.strip(), key, clock.instant());
    }

    public BackupCodes newBackupCodes() {
        List<String> readable = BackupCodes.draw();
        // Dix empreintes lentes : elles se calculent en même temps.
        return new BackupCodes(readable, readable.parallelStream().map(code -> encoder.encode(BackupCodes.normalize(code))).toList());
    }
}

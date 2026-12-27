package dev.harold.portfolio.core.access;

import dev.harold.portfolio.core.access.Attempt.Reason;
import dev.harold.portfolio.core.alert.SecurityAlerts;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * U-09 : entrer dans l'administration avec le mot de passe, puis un code. La vérification du mot de passe est lente
 * exprès : elle se fait hors de toute transaction, pour ne pas retenir la base.
 */
@Service
public class SignIn {

    private final Administrators administrators;
    private final KnownDevices devices;
    private final AttemptCounter counter;
    private final AppCodes appCodes;
    private final PasswordEncoder encoder;
    private final Journal journal;
    private final SecurityAlerts alerts;
    private final TransactionOperations transaction;
    private final Clock clock;
    /** Vérifié quand le compte ou l'e-mail n'existe pas : la réponse prend le même temps et ne donne aucun indice. */
    private final String decoyHash;

    SignIn(Administrators administrators, KnownDevices devices, AttemptCounter counter, AppCodes appCodes, PasswordEncoder encoder,
           Journal journal, SecurityAlerts alerts, TransactionOperations transaction, Clock clock) {
        this.administrators = administrators;
        this.devices = devices;
        this.counter = counter;
        this.appCodes = appCodes;
        this.encoder = encoder;
        this.journal = journal;
        this.alerts = alerts;
        this.transaction = transaction;
        this.clock = clock;
        this.decoyHash = encoder.encode(Digests.newToken());
    }

    /** Première étape : l'e-mail et le mot de passe. */
    public Attempt checkPassword(String email, String password, Visitor visitor) {
        return attempt(visitor, device -> {
            Optional<Administrator> account = administrators.find();
            if (closedAt().isPresent()) {
                counter.giveBack(device);
                journal.recordAgain(JournalAction.REFUSED_WHILE_CLOSED, visitor.deviceName(), closedAt().get());
                return new Attempt.Closed();
            }
            boolean rightPassword = encoder.matches(PasswordRules.normalize(password), account.map(Administrator::passwordHash).orElse(decoyHash));
            boolean rightEmail = account.map(Administrator::email).filter(email.strip()::equalsIgnoreCase).isPresent();
            if (!rightPassword || !rightEmail) {
                return refuse(device, visitor, Reason.CREDENTIALS, account);
            }
            counter.giveBack(device);
            return new Attempt.Accepted(account.get().sessionStamp());
        });
    }

    /** Deuxième étape : un code de l'application, ou un code de secours. L'appareil devient reconnu (SEC-03). */
    public Attempt checkCode(SecondFactor factor, UUID sessionStamp, Visitor visitor) {
        return attempt(visitor, device -> {
            Optional<Administrator> account = administrators.find().filter(found -> found.sessionStamp().equals(sessionStamp));
            Optional<Reason> problem = account.isEmpty() ? Optional.of(Reason.WRONG_CODE) : problemWith(factor, account.get(), visitor);
            if (problem.isPresent()) {
                return refuse(device, visitor, problem.get(), account);
            }
            return transaction.execute(status -> enter(device, visitor, account.get()));
        });
    }

    /** SEC-05 : le mot de passe et un code, redemandés avant une action sensible. */
    public Attempt confirm(String password, SecondFactor factor, Visitor visitor) {
        return attempt(visitor, device -> {
            Administrator account = administrators.find().orElseThrow();
            if (!encoder.matches(PasswordRules.normalize(password), account.passwordHash())) {
                return refuse(device, visitor, Reason.PASSWORD, Optional.of(account));
            }
            Optional<Reason> problem = problemWith(factor, account, visitor);
            if (problem.isPresent()) {
                return refuse(device, visitor, problem.get(), Optional.of(account));
            }
            counter.giveBack(device);
            return new Attempt.Accepted(account.sessionStamp());
        });
    }

    /** SEC-04 : faux dès que le mot de passe a changé ou que l'accès a été rétabli. */
    public boolean isCurrent(UUID sessionStamp) {
        return administrators.find().map(Administrator::sessionStamp).filter(sessionStamp::equals).isPresent();
    }

    /** Un lien d'accès ouvert avant la fermeture ne sert plus : ses trois écrans la rouvriraient. */
    public boolean hasClosedSince(Instant moment) {
        return closedAt().filter(closed -> !closed.isBefore(moment)).isPresent();
    }

    private Optional<Instant> closedAt() {
        return administrators.find().map(Administrator::closedAt);
    }

    private interface Check {
        Attempt with(UUID device);
    }

    private Attempt attempt(Visitor visitor, Check check) {
        UUID device = devices.find(visitor.deviceToken()).orElse(null);
        Optional<Instant> blockedUntil = counter.reserve(device);
        if (blockedUntil.isPresent()) {
            journal.recordAgain(JournalAction.REFUSED_WHILE_BLOCKED, visitor.deviceName(), blockedUntil.get().minus(AttemptCounter.BLOCK));
            return new Attempt.Blocked(blockedUntil.get());
        }
        return check.with(device);
    }

    private Attempt enter(UUID device, Visitor visitor, Administrator account) {
        String token = visitor.deviceToken();
        if (device == null) {
            counter.giveBack(null);
            token = devices.add(visitor.deviceName());
            journal.record(JournalAction.SIGNED_IN_FROM_NEW_DEVICE, visitor.deviceName());
            alerts.newDevice(account.email(), visitor.deviceName());
        } else {
            counter.clear(device);
            devices.renew(device, visitor.deviceName());
            journal.record(JournalAction.SIGNED_IN, visitor.deviceName());
        }
        return new Attempt.Entered(account.sessionStamp(), token);
    }

    private Attempt refuse(UUID device, Visitor visitor, Reason reason, Optional<Administrator> account) {
        return transaction.execute(status -> {
            boolean wrongCode = reason == Reason.WRONG_CODE || reason == Reason.USED_CODE;
            journal.record(wrongCode ? JournalAction.WRONG_CODE : JournalAction.WRONG_CREDENTIALS, visitor.deviceName());
            // Un code juste mais déjà utilisé vient presque toujours de Harold, trop rapide : il compte comme un échec, sans alerte.
            if (reason == Reason.WRONG_CODE) {
                account.ifPresent(found -> alerts.wrongCodeAfterPassword(found.email(), visitor.deviceName()));
            }
            AttemptCounter.Failure failure = counter.fail(device);
            if (failure.blockedUntil() == null) {
                return new Attempt.Refused(reason, failure.remaining());
            }
            journal.record(JournalAction.ACCESS_BLOCKED, visitor.deviceName());
            administrators.find().ifPresent(found ->
                    alerts.accessBlocked(found.email(), visitor.deviceName(), device != null, AttemptCounter.MAXIMUM, failure.blockedUntil()));
            return new Attempt.Blocked(failure.blockedUntil());
        });
    }

    private Optional<Reason> problemWith(SecondFactor factor, Administrator account, Visitor visitor) {
        return switch (factor) {
            case SecondFactor.AppCode(String digits) -> {
                OptionalLong step = appCodes.stepOf(digits.strip(), administrators.appKeyOf(account), clock.instant());
                yield step.isEmpty() ? Optional.of(Reason.WRONG_CODE)
                        : administrators.useCodeOfStep(step.getAsLong()) ? Optional.empty() : Optional.of(Reason.USED_CODE);
            }
            case SecondFactor.BackupCode(String text) -> {
                String code = BackupCodes.normalize(text);
                boolean used = administrators.unusedBackupCodes().stream()
                        .filter(saved -> encoder.matches(code, saved.hash()))
                        .findFirst()
                        .filter(saved -> administrators.useBackupCode(saved.id()))
                        .isPresent();
                if (used) {
                    journal.record(JournalAction.BACKUP_CODE_USED, visitor.deviceName());
                }
                yield used ? Optional.empty() : Optional.of(Reason.WRONG_CODE);
            }
        };
    }
}

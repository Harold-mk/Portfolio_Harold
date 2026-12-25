package dev.harold.portfolio.core.access;

import dev.harold.portfolio.core.access.AccessSecrets.HashedPassword;
import dev.harold.portfolio.core.alert.SecurityAlerts;
import dev.harold.portfolio.core.alert.SecurityAlerts.Setting;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Réglages, groupe Sécurité. L'administration demande une confirmation avant chaque changement (SEC-05). */
@Service
@Transactional
public class SecuritySettings {

    public record Status(String email, Instant passwordChangedAt, Instant appLinkedAt, int backupCodesLeft) {
    }

    private final Administrators administrators;
    private final Journal journal;
    private final SecurityAlerts alerts;

    SecuritySettings(Administrators administrators, Journal journal, SecurityAlerts alerts) {
        this.administrators = administrators;
        this.journal = journal;
        this.alerts = alerts;
    }

    public Status status() {
        Administrator account = administrators.find().orElseThrow();
        return new Status(account.email(), account.passwordChangedAt(), account.appLinkedAt(), administrators.unusedBackupCodes().size());
    }

    /** SEC-04 : ferme aussi toutes les sessions. */
    public void changePassword(HashedPassword password, Visitor visitor) {
        administrators.changePassword(password.hash());
        announce(JournalAction.PASSWORD_CHANGED, Setting.PASSWORD, visitor);
    }

    public void linkPhone(AppKey key, long codeStep, Visitor visitor) {
        administrators.changeAppKey(key, codeStep);
        announce(JournalAction.PHONE_LINKED, Setting.PHONE, visitor);
    }

    public void replaceBackupCodes(BackupCodes codes, Visitor visitor) {
        administrators.replaceBackupCodes(codes.hashes());
        announce(JournalAction.BACKUP_CODES_CREATED, Setting.BACKUP_CODES, visitor);
    }

    private void announce(JournalAction action, Setting setting, Visitor visitor) {
        journal.record(action, visitor.deviceName());
        alerts.settingChanged(administrators.find().orElseThrow().email(), setting, visitor.deviceName());
    }
}

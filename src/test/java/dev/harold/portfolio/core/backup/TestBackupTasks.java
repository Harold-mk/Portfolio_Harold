package dev.harold.portfolio.core.backup;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dev.harold.portfolio.core.access.AccountEmail;
import dev.harold.portfolio.core.alert.Mailbox;
import dev.harold.portfolio.core.media.FilesDisk;
import java.time.Clock;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionOperations;

/** Le contrôle des copies, demandé par un test, avec un disque dont il choisit la place. */
@TestConfiguration(proxyBeanMethods = false)
public class TestBackupTasks {

    public static class Watch {

        private final BackupAlerts alerts;
        private final TransactionOperations transaction;
        private FilesDisk.Space space;

        Watch(Backups backups, AccountEmail account, Mailbox mailbox, JdbcClient database, Clock clock, TransactionOperations transaction) {
            FilesDisk disk = mock();
            when(disk.space()).thenAnswer(question -> space);
            this.alerts = new BackupAlerts(backups, disk, account, mailbox, database, clock);
            this.transaction = transaction;
        }

        public void check(long freeMegabytes, long totalGigabytes) {
            space = new FilesDisk.Space(freeMegabytes * 1_000_000, totalGigabytes * 1_000_000_000);
            transaction.executeWithoutResult(status -> alerts.check());
        }
    }

    @Bean
    Watch watch(Backups backups, AccountEmail account, Mailbox mailbox, JdbcClient database, Clock clock, TransactionOperations transaction) {
        return new Watch(backups, account, mailbox, database, clock, transaction);
    }
}

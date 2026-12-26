package dev.harold.portfolio.core.backup;

import java.util.concurrent.TimeUnit;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** Surveille les copies. Absent des tests et des commandes du serveur. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty("regular-tasks")
class BackupTasks {

    private final BackupAlerts alerts;

    BackupTasks(BackupAlerts alerts) {
        this.alerts = alerts;
    }

    /** Après un long arrêt, la copie en retard part au démarrage : elle a le temps de finir avant le premier contrôle. */
    @Scheduled(initialDelay = 15, fixedDelay = 5, timeUnit = TimeUnit.MINUTES)
    void check() {
        alerts.check();
    }
}

package dev.harold.portfolio.core.visit;

import java.util.concurrent.TimeUnit;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** Ce que le site oublie seul. Absent des tests et des commandes du serveur. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty("regular-tasks")
class VisitTasks {

    private final VisitArchive archive;
    private final VisitLimits limits;

    VisitTasks(VisitArchive archive, VisitLimits limits) {
        this.archive = archive;
        this.limits = limits;
    }

    /** R-26. Une heure après la copie de la nuit, et une fois peu après chaque démarrage. */
    @Scheduled(cron = "0 45 4 * * *", zone = "Europe/Paris")
    @Scheduled(initialDelay = 5, fixedDelay = Long.MAX_VALUE, timeUnit = TimeUnit.MINUTES)
    void forgetVisits() {
        archive.forgetOld();
    }

    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.MINUTES)
    void forgetConnections() {
        limits.forgetOld();
    }
}

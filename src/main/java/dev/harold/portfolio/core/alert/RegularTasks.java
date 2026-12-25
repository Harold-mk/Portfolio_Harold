package dev.harold.portfolio.core.alert;

import dev.harold.portfolio.core.journal.Journal;
import java.util.concurrent.TimeUnit;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** Ce que le site fait seul, à intervalles réguliers. Absent des tests et de la commande d'accès. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty("regular-tasks")
class RegularTasks {

    private final Mailbox mailbox;
    private final SecurityAlerts alerts;
    private final Journal journal;

    RegularTasks(Mailbox mailbox, SecurityAlerts alerts, Journal journal) {
        this.mailbox = mailbox;
        this.alerts = alerts;
        this.journal = journal;
    }

    @Scheduled(fixedDelay = 5, timeUnit = TimeUnit.SECONDS)
    void sendEmails() {
        mailbox.sendDue();
    }

    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.MINUTES)
    void sendSummaries() {
        alerts.sendDueSummaries();
    }

    @Scheduled(cron = "0 30 4 * * *", zone = "Europe/Paris")
    void cleanJournal() {
        journal.forgetOldLines();
    }
}

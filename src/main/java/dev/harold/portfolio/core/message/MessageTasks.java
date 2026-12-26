package dev.harold.portfolio.core.message;

import java.util.concurrent.TimeUnit;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/** Ce que le site fait seul avec les messages. Absent des tests et des commandes du serveur. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty("regular-tasks")
class MessageTasks {

    private final MessageEmails emails;
    private final Messages messages;
    private final ContactLimits limits;

    MessageTasks(MessageEmails emails, Messages messages, ContactLimits limits) {
        this.emails = emails;
        this.messages = messages;
        this.limits = limits;
    }

    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.MINUTES)
    void sendSummary() {
        emails.sendDueSummary();
    }

    /** R-09, U-14 : les messages de plus de 12 mois, et les empreintes qui ne servent plus. */
    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.MINUTES)
    void forget() {
        messages.forgetOld();
        limits.forgetOld();
    }
}

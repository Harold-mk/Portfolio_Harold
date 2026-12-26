package dev.harold.portfolio.core.message;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

/** Ce que le site fait chaque minute avec les messages. Un test le demande quand il en a besoin. */
@TestConfiguration(proxyBeanMethods = false)
public class TestMessageTasks {

    public static class Minute {

        private final MessageTasks tasks;

        Minute(MessageTasks tasks) {
            this.tasks = tasks;
        }

        public void passes() {
            tasks.sendSummary();
            tasks.forget();
        }
    }

    @Bean
    Minute minute(MessageEmails emails, Messages messages, ContactLimits limits) {
        return new Minute(new MessageTasks(emails, messages, limits));
    }
}

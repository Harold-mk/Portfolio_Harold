package dev.harold.portfolio.core.alert;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** @param from expéditeur des e-mails du site */
@ConfigurationProperties("mail")
record MailProperties(String from) {
}

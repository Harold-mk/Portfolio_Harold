package dev.harold.portfolio.core.alert;

import dev.harold.portfolio.core.Dates;
import jakarta.mail.MessagingException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

/**
 * File d'attente des e-mails, dans la base. L'action qui provoque un e-mail n'attend pas la messagerie,
 * et une panne de la messagerie ne perd rien : l'envoi est retenté.
 */
@Component
class Mailbox {

    private static final Logger log = LoggerFactory.getLogger(Mailbox.class);
    private static final Duration LONGEST_WAIT = Duration.ofHours(1);

    private record Email(long id, String recipient, String subject, List<String> paragraphs, int attempts) {
    }

    private final JdbcClient database;
    private final JavaMailSender messenger;
    private final TemplateEngine templates;
    private final MailProperties properties;
    private final Clock clock;

    Mailbox(JdbcClient database, JavaMailSender messenger, TemplateEngine templates, MailProperties properties, Clock clock) {
        this.database = database;
        this.messenger = messenger;
        this.templates = templates;
        this.properties = properties;
        this.clock = clock;
    }

    void put(String recipient, String subject, String... paragraphs) {
        database.sql("""
                        insert into outgoing_email (recipient, subject, paragraphs, created_at, next_attempt_at)
                        values (:recipient, :subject, :paragraphs, :now, :now)
                        """)
                .param("recipient", recipient)
                .param("subject", subject)
                .param("paragraphs", paragraphs)
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
    }

    void sendDue() {
        List<Email> due = database.sql("""
                        select id, recipient, subject, paragraphs, attempts from outgoing_email
                         where next_attempt_at <= :now order by id limit 20
                        """)
                .param("now", Dates.toDatabase(clock.instant()))
                .query((row, number) -> new Email(row.getLong("id"), row.getString("recipient"), row.getString("subject"),
                        Arrays.asList((String[]) row.getArray("paragraphs").getArray()), row.getInt("attempts")))
                .list();
        due.forEach(this::send);
    }

    private void send(Email email) {
        try {
            var message = messenger.createMimeMessage();
            var helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(properties.from());
            helper.setTo(email.recipient());
            helper.setSubject(email.subject());
            var context = new Context();
            context.setVariable("title", email.subject());
            context.setVariable("paragraphs", email.paragraphs());
            helper.setText(String.join("\n\n", email.paragraphs()), templates.process("emails/alert", context));
            helper.addInline("icon", new ClassPathResource("static/assets/icons/icon-180.png"));
            messenger.send(message);
            database.sql("delete from outgoing_email where id = :id").param("id", email.id()).update();
        } catch (MailException | MessagingException failure) {
            Duration wait = Duration.ofMinutes(1L << Math.min(email.attempts(), 6));
            Instant next = clock.instant().plus(wait.compareTo(LONGEST_WAIT) > 0 ? LONGEST_WAIT : wait);
            log.warn("Un e-mail n'est pas parti, nouvel essai à {} : {}", next, failure.getMessage());
            database.sql("update outgoing_email set attempts = attempts + 1, next_attempt_at = :next where id = :id")
                    .param("next", Dates.toDatabase(next))
                    .param("id", email.id())
                    .update();
        }
    }
}

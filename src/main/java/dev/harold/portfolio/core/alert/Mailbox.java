package dev.harold.portfolio.core.alert;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.alert.OutgoingEmail.Kind;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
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
public class Mailbox {

    private static final Logger log = LoggerFactory.getLogger(Mailbox.class);
    private static final Duration LONGEST_WAIT = Duration.ofHours(1);

    private record Waiting(long id, int attempts, OutgoingEmail email) {

        static Waiting read(ResultSet row, int number) throws SQLException {
            return new Waiting(row.getLong("id"), row.getInt("attempts"), new OutgoingEmail(Kind.valueOf(row.getString("kind")), row.getString("recipient"),
                    Language.fromCode(row.getString("language")).orElseThrow(), row.getString("subject"),
                    Arrays.asList((String[]) row.getArray("paragraphs").getArray()), row.getObject("message_id", UUID.class), Dates.fromDatabase(row, "expires_at")));
        }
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
        put(OutgoingEmail.alert(recipient, subject, paragraphs));
    }

    public void put(OutgoingEmail email) {
        database.sql("""
                        insert into outgoing_email (kind, recipient, language, subject, paragraphs, message_id, expires_at, created_at, next_attempt_at)
                        values (:kind, :recipient, :language, :subject, :paragraphs, :message, :expires, :now, :now)
                        """)
                .param("kind", email.kind().name())
                .param("recipient", email.recipient())
                .param("language", email.language().code())
                .param("subject", email.subject())
                .param("paragraphs", email.paragraphs().toArray(String[]::new))
                .param("message", email.message())
                .param("expires", email.expiresAt() == null ? null : Dates.toDatabase(email.expiresAt()))
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
    }

    void sendDue() {
        int abandoned = database.sql("delete from outgoing_email where expires_at <= :now").param("now", Dates.toDatabase(clock.instant())).update();
        if (abandoned > 0) {
            log.warn("{} e-mail(s) abandonné(s) : ils n'ont pas pu partir à temps.", abandoned);
        }
        database.sql("select * from outgoing_email where next_attempt_at <= :now order by id limit 20")
                .param("now", Dates.toDatabase(clock.instant()))
                .query(Waiting::read)
                .list()
                .forEach(this::send);
    }

    private void send(Waiting waiting) {
        try {
            messenger.send(write(waiting.email()));
            database.sql("delete from outgoing_email where id = :id").param("id", waiting.id()).update();
        } catch (MailException | MessagingException failure) {
            Duration wait = Duration.ofMinutes(1L << Math.min(waiting.attempts(), 6));
            Instant next = clock.instant().plus(wait.compareTo(LONGEST_WAIT) > 0 ? LONGEST_WAIT : wait);
            log.warn("Un e-mail n'est pas parti, nouvel essai à {} : {}", next, failure.getMessage());
            database.sql("update outgoing_email set attempts = attempts + 1, next_attempt_at = :next where id = :id")
                    .param("next", Dates.toDatabase(next))
                    .param("id", waiting.id())
                    .update();
        }
    }

    private MimeMessage write(OutgoingEmail email) throws MessagingException {
        var message = messenger.createMimeMessage();
        var helper = new MimeMessageHelper(message, true, "UTF-8");
        helper.setFrom(properties.from());
        helper.setTo(email.recipient());
        helper.setSubject(email.subject());
        var context = new Context();
        context.setVariable("language", email.language().code());
        context.setVariable("title", email.subject());
        context.setVariable("paragraphs", email.paragraphs());
        helper.setText(String.join("\n\n", email.paragraphs()), templates.process("emails/" + email.kind().name().toLowerCase(Locale.ROOT), context));
        switch (email.kind()) {
            case ALERT -> helper.addInline("icon", new ClassPathResource("static/assets/icons/icon-180.png"));
            case ACKNOWLEDGEMENT -> {
                helper.addInline("signature", new ClassPathResource("emails/signature.png"));
                // Une réponse automatique se déclare : une autre messagerie automatique n'y répond pas (RFC 3834).
                message.setHeader("Auto-Submitted", "auto-replied");
            }
        }
        return message;
    }
}

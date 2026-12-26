package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.access.AccountEmail;
import dev.harold.portfolio.core.alert.Mailbox;
import dev.harold.portfolio.core.alert.OutgoingEmail;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** R-04 : l'alerte à Harold et l'accusé de réception. Les deux attendent dans la file, donc une panne de la messagerie ne perd rien (V-14). */
@Component
@Transactional
class MessageEmails {

    /** Sans plafond, un robot qui change de connexion épuiserait les envois du jour, et bloquerait les alertes de sécurité. */
    static final int ALERTS = 20;
    private static final Duration SUMMARY_AFTER = Duration.ofHours(24);
    /** Plus tard, un accusé de réception n'a plus de sens. */
    private static final Duration ACKNOWLEDGEMENT_LASTS = Duration.ofHours(24);

    /** Une messagerie change « exemple.fr » en lien. Un espace invisible après ces signes l'en empêche. */
    private static final Pattern LINK_SIGNS = Pattern.compile("(?<=[.:/@])(?=\\S)");
    private static final String INVISIBLE_SPACE = "\u200B";

    private record Summary(String recipient, int repeats, Instant firstAt, Instant lastAt) {

        static Summary read(ResultSet row, int number) throws SQLException {
            return new Summary(row.getString("recipient"), row.getInt("repeats"), Dates.fromDatabase(row, "first_at"), Dates.fromDatabase(row, "last_at"));
        }
    }

    private final Mailbox mailbox;
    private final AccountEmail account;
    private final JdbcClient database;
    private final Clock clock;

    MessageEmails(Mailbox mailbox, AccountEmail account, JdbcClient database, Clock clock) {
        this.mailbox = mailbox;
        this.account = account;
        this.database = database;
        this.clock = clock;
    }

    /** Dit à Harold qui écrit et pour quoi. Le texte du message reste dans l'administration, où il s'efface un jour. */
    void announce(Message message) {
        sendDueSummary();
        account.find().filter(this::isAnnounced).ifPresent(recipient -> {
            String company = message.company().isEmpty() ? "" : ", " + plain(message.company()) + ",";
            mailbox.put(OutgoingEmail.alert(recipient, "Nouveau message : " + plain(message.subject()),
                    plain(message.name()) + company + " vous a écrit le " + Dates.dayAndTime(message.receivedAt()) + ".",
                    "Son message est dans l’administration, rubrique Messages. Cette alerte ne contient jamais de lien.").about(message.id()));
        });
    }

    /** SEC-12 : aucun mot du visiteur, donc un robot ne peut pas se servir du site pour écrire à un inconnu. */
    void acknowledge(Message message) {
        boolean french = message.language() == Language.FRENCH;
        List<String> paragraphs = french
                ? List.of("Merci pour votre message. Je le lis et je vous réponds à cette adresse.",
                        "E-mail automatique. Vous n’avez pas écrit sur mon site\u00a0? Quelqu’un a saisi votre adresse par erreur\u00a0: ne tenez pas compte de cet e-mail.")
                : List.of("Thank you for your message. I’ll read it and reply to you at this address.",
                        "Automatic email. You didn’t write on my site? Someone entered your address by mistake: please ignore this email.");
        mailbox.put(new OutgoingEmail(OutgoingEmail.Kind.ACKNOWLEDGEMENT, message.email(), message.language(),
                french ? "Votre message est arrivé" : "Your message has arrived", paragraphs, message.id(), clock.instant().plus(ACKNOWLEDGEMENT_LASTS)));
    }

    /** Un seul e-mail pour tous les messages arrivés après les vingt premières alertes. */
    void sendDueSummary() {
        database.sql("delete from message_digest where ends_at <= :now returning *")
                .param("now", Dates.toDatabase(clock.instant()))
                .query(Summary::read)
                .optional()
                .filter(summary -> summary.repeats() > 0)
                .ifPresent(this::send);
    }

    private void send(Summary summary) {
        String first = Dates.dayAndTime(summary.firstAt());
        if (summary.repeats() == 1) {
            mailbox.put(OutgoingEmail.alert(summary.recipient(), "Un autre message en 24 heures",
                    "Il est arrivé après les vingt premières alertes, le " + first + ".",
                    "Il est dans l’administration, rubrique Messages."));
        } else {
            mailbox.put(OutgoingEmail.alert(summary.recipient(), summary.repeats() + " autres messages en 24 heures",
                    "Ils sont arrivés après les vingt premières alertes, entre le " + first + " et le " + Dates.dayAndTime(summary.lastAt())
                            + ". Un tel nombre vient souvent d’un robot.",
                    "Tous sont dans l’administration, rubrique Messages."));
        }
    }

    /** Vrai pour les vingt premiers messages d'une période de 24 heures. Les suivants attendent le résumé. */
    private boolean isAnnounced(String recipient) {
        return database.sql("""
                        insert into message_digest as digest (recipient, ends_at) values (:recipient, :end)
                        on conflict (id) do update
                           set alerts = least(digest.alerts + 1, :most),
                               repeats = digest.repeats + case when digest.alerts < :most then 0 else 1 end,
                               first_at = case when digest.alerts < :most then null else coalesce(digest.first_at, cast(:now as timestamptz)) end,
                               last_at = case when digest.alerts < :most then null else cast(:now as timestamptz) end
                        returning repeats
                        """)
                .param("recipient", recipient)
                .param("end", Dates.toDatabase(clock.instant().plus(SUMMARY_AFTER)))
                .param("most", ALERTS)
                .param("now", Dates.toDatabase(clock.instant()))
                .query(Integer.class)
                .single() == 0;
    }

    private static String plain(String written) {
        return LINK_SIGNS.matcher(written).replaceAll(INVISIBLE_SPACE);
    }
}

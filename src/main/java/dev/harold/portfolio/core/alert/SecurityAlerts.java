package dev.harold.portfolio.core.alert;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * SEC-30 : ce que Harold apprend par e-mail. Une alerte ne contient jamais de lien :
 * un e-mail qui demande de cliquer est donc toujours suspect.
 */
@Component
@Transactional
public class SecurityAlerts {

    /** Les réglages dont le changement est annoncé. */
    public enum Setting { PASSWORD, PHONE, BACKUP_CODES }

    /** Les alertes qu'un inconnu peut répéter : la première part, les suivantes attendent un résumé. */
    private enum Repeatable { ACCESS_BLOCKED, WRONG_CODE }

    private static final Duration SUMMARY_AFTER = Duration.ofHours(24);
    private static final String CHANGE_PASSWORD = "Si ce n’est pas vous, changez votre mot de passe tout de suite dans Réglages."; // Un texte, pas un secret. betterleaks:allow
    private static final String RUN_COMMAND = "Si ce n’est pas vous, relancez la commande d’accès sur le serveur.";

    private record Summary(Repeatable kind, String recipient, Instant startedAt, int repeats, int attempts, Instant firstAt, Instant lastAt) {

        static Summary read(ResultSet row, int number) throws SQLException {
            return new Summary(Repeatable.valueOf(row.getString("kind")), row.getString("recipient"),
                    Dates.fromDatabase(row, "ends_at").minus(SUMMARY_AFTER), row.getInt("repeats"), row.getInt("attempts"),
                    Dates.fromDatabase(row, "first_at"), Dates.fromDatabase(row, "last_at"));
        }
    }

    private final Mailbox mailbox;
    private final Journal journal;
    private final JdbcClient database;
    private final Clock clock;

    SecurityAlerts(Mailbox mailbox, Journal journal, JdbcClient database, Clock clock) {
        this.mailbox = mailbox;
        this.journal = journal;
        this.database = database;
        this.clock = clock;
    }

    public void newDevice(String recipient, String device) {
        mailbox.put(recipient, "Connexion depuis un nouvel appareil",
                "Une connexion a réussi le " + now() + ", depuis " + device + ".",
                "Si ce n’est pas vous, changez votre mot de passe dans Réglages. Toutes les sessions se fermeront.");
    }

    /** @param recognized l'appareil bloqué est un appareil reconnu, qui a son propre compteur (SEC-03) */
    public void accessBlocked(String recipient, String device, boolean recognized, int attempts, Instant until) {
        if (isFirst(Repeatable.ACCESS_BLOCKED, recipient, attempts)) {
            String end = Dates.time(until);
            mailbox.put(recipient, "Accès bloqué pendant 15 minutes",
                    recognized
                            ? "Cinq essais faux ont fermé l’accès à votre appareil, " + device + ", jusqu’à " + end + "."
                            : "Cinq essais faux ont fermé l’accès aux appareils inconnus jusqu’à " + end + ". Le dernier venait de " + device + ".",
                    (recognized ? "Vos autres appareils reconnus entrent toujours." : "Vos appareils reconnus entrent toujours.")
                            + " Les blocages des 24 prochaines heures seront résumés dans un seul e-mail.");
        }
    }

    public void wrongCodeAfterPassword(String recipient, String device) {
        if (isFirst(Repeatable.WRONG_CODE, recipient, 1)) {
            mailbox.put(recipient, "Votre mot de passe est peut-être connu",
                    "Un code faux a suivi votre mot de passe, le " + now() + ", depuis " + device + ".",
                    CHANGE_PASSWORD,
                    "Les codes faux des 24 prochaines heures seront résumés dans un seul e-mail.");
        }
    }

    public void settingChanged(String recipient, Setting setting, String device) {
        switch (setting) {
            case PASSWORD -> {
                // Le compte des alertes répétées repart à zéro. Ce qui attendait un résumé part maintenant.
                sendSummaries("delete from alert_digest returning *", clock.instant());
                mailbox.put(recipient, "Mot de passe changé",
                        "Le mot de passe de l’administration a été changé le " + now() + ", depuis " + device + ". Toutes les sessions sont fermées.",
                        RUN_COMMAND);
            }
            case PHONE -> mailbox.put(recipient, "Nouveau téléphone relié",
                    "Un autre téléphone donne les codes de l’administration depuis le " + now() + ". Il a été relié depuis " + device + ". L’ancien ne sert plus.",
                    RUN_COMMAND);
            case BACKUP_CODES -> mailbox.put(recipient, "Nouveaux codes de secours",
                    "Dix codes de secours ont été créés le " + now() + ", depuis " + device + ". Les anciens ne servent plus.",
                    RUN_COMMAND);
        }
    }

    /** SEC-06 : l'accès vient d'être créé, ou rétabli, avec le lien du serveur. */
    public void accessRestored(List<String> recipients, boolean first, String device) {
        sendSummaries("delete from alert_digest returning *", clock.instant());
        for (String recipient : recipients) {
            mailbox.put(recipient, first ? "Accès à l’administration créé" : "Accès à l’administration rétabli",
                    first
                            ? "Le mot de passe, le téléphone et les codes de secours ont été choisis le " + now() + ", depuis " + device + "."
                            : "Le mot de passe, le téléphone et les codes de secours ont été remplacés le " + now() + ", depuis " + device + ". Toutes les sessions sont fermées.",
                    RUN_COMMAND);
        }
    }

    public void sendDueSummaries() {
        sendSummaries("delete from alert_digest where ends_at <= :now returning *", clock.instant());
    }

    private void sendSummaries(String takeSummaries, Instant now) {
        var request = database.sql(takeSummaries);
        if (takeSummaries.contains(":now")) {
            request = request.param("now", Dates.toDatabase(now));
        }
        request.query(Summary::read).list().stream().filter(summary -> summary.repeats() > 0).forEach(this::send);
    }

    private void send(Summary summary) {
        int repeats = summary.repeats();
        String times = repeats == 1 ? "une autre fois" : repeats + " autres fois";
        String dates = repeats == 1
                ? " C’était le " + Dates.dayAndTime(summary.firstAt()) + "."
                : " La première date du " + Dates.dayAndTime(summary.firstAt()) + ", la dernière du " + Dates.dayAndTime(summary.lastAt()) + ".";
        switch (summary.kind()) {
            case ACCESS_BLOCKED -> mailbox.put(summary.recipient(),
                    repeats == 1 ? "Un autre blocage en 24 heures" : repeats + " autres blocages en 24 heures",
                    "Depuis la première alerte, l’accès a été bloqué " + times + ", après " + summary.attempts() + " essais faux." + dates,
                    journal.hasHappenedSince(JournalAction.SIGNED_IN_FROM_NEW_DEVICE, summary.startedAt())
                            ? "Pendant ce temps, un nouvel appareil est entré : une autre alerte l’annonce. Si ce n’est pas vous, changez votre mot de passe."
                            : "Aucun appareil inconnu n’est entré. Le détail est dans le journal.");
            case WRONG_CODE -> mailbox.put(summary.recipient(),
                    repeats == 1 ? "Un autre code faux en 24 heures" : repeats + " autres codes faux en 24 heures",
                    "Depuis la première alerte, un code faux a suivi votre mot de passe " + times + "." + dates,
                    CHANGE_PASSWORD);
        }
    }

    /** Vrai pour la première alerte d'une période de 24 heures. Les suivantes s'ajoutent au résumé. */
    private boolean isFirst(Repeatable kind, String recipient, int attempts) {
        return database.sql("""
                        insert into alert_digest as digest (kind, recipient, ends_at) values (:kind, :recipient, :end)
                        on conflict (kind) do update
                           set repeats = digest.repeats + 1,
                               attempts = digest.attempts + :attempts,
                               first_at = coalesce(digest.first_at, :now),
                               last_at = :now
                        returning repeats
                        """)
                .param("kind", kind.name())
                .param("recipient", recipient)
                .param("end", Dates.toDatabase(clock.instant().plus(SUMMARY_AFTER)))
                .param("attempts", attempts)
                .param("now", Dates.toDatabase(clock.instant()))
                .query(Integer.class)
                .single() == 0;
    }

    private String now() {
        return Dates.dayAndTime(clock.instant());
    }
}

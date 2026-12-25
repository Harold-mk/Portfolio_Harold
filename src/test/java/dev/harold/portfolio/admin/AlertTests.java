package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.alert.TestMailbox.Email;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AlertTests extends AdminTest {

    @BeforeEach
    void account() {
        createAccount();
    }

    private Email onlyEmail() {
        List<Email> emails = inbox.read();
        assertThat(emails).hasSize(1);
        Email email = emails.getFirst();
        assertThat(email.recipients()).containsExactly(EMAIL);
        // Choix 11 : jamais de lien, donc un e-mail qui demande de cliquer est toujours suspect.
        assertThat(email.text() + email.html()).doesNotContainIgnoringCase("href", "http://", "https://", "www.");
        inbox.empty();
        return email;
    }

    private static String readable(Email email) {
        return email.text().replace('\u00a0', ' ').replaceAll("\\s+", " ").strip();
    }

    private void block(Browser browser) {
        for (int i = 0; i < 5; i++) {
            tryPassword(browser, WRONG_PASSWORD);
        }
    }

    @Test
    @DisplayName("SEC-30 : une connexion depuis un nouvel appareil prévient Harold, les suivantes non")
    void newDevice() {
        Browser harold = signIn(firefox());
        Email email = onlyEmail();
        assertThat(email.subject()).isEqualTo("Connexion depuis un nouvel appareil");
        assertThat(readable(email)).isEqualTo("Une connexion a réussi le 25 décembre à 14 h 05, depuis Firefox sous Windows. "
                + "Si ce n’est pas vous, changez votre mot de passe dans Réglages. Toutes les sessions se fermeront.");
        harold.post("/api/sign-out");
        signIn(harold);
        assertThat(inbox.read()).isEmpty();
    }

    @Test
    @DisplayName("SEC-30 : vingt blocages en un jour donnent deux e-mails, l'alerte et le résumé")
    void twentyBlocksGiveTwoEmails() {
        for (int i = 0; i < 20; i++) {
            block(chrome());
            clock.advance(Duration.ofMinutes(16));
        }
        Email first = onlyEmail();
        assertThat(first.subject()).isEqualTo("Accès bloqué pendant 15 minutes");
        assertThat(readable(first)).contains("jusqu’à 14 h 20", "Le dernier venait de Chrome sous Linux", "Vos appareils reconnus entrent toujours");

        clock.advance(Duration.ofHours(24));
        Email summary = onlyEmail();
        assertThat(summary.subject()).isEqualTo("19 autres blocages en 24 heures");
        assertThat(readable(summary)).contains("19 autres fois, après 95 essais faux", "La première date du 25 décembre à 14 h 21", "la dernière du 25 décembre à 19 h 09",
                "Aucun appareil inconnu n’est entré");

        // Le jour suivant commence un nouveau compte.
        block(chrome());
        assertThat(onlyEmail().subject()).isEqualTo("Accès bloqué pendant 15 minutes");
    }

    @Test
    @DisplayName("SEC-30 : un seul blocage ne donne pas de résumé")
    void oneBlockHasNoSummary() {
        block(chrome());
        onlyEmail();
        clock.advance(Duration.ofHours(25));
        assertThat(inbox.read()).isEmpty();
    }

    @Test
    @DisplayName("SEC-30 : le résumé dit qu'un nouvel appareil est entré")
    void summaryTellsAboutANewDevice() {
        block(chrome());
        clock.advance(Duration.ofMinutes(16));
        block(chrome());
        clock.advance(Duration.ofMinutes(16));
        signIn(chrome());
        clock.advance(Duration.ofHours(24));
        Email summary = inbox.read().getLast();
        assertThat(summary.subject()).isEqualTo("Un autre blocage en 24 heures");
        assertThat(readable(summary)).contains("un nouvel appareil est entré");
    }

    @Test
    @DisplayName("SEC-30 : le blocage de l'appareil de Harold est annoncé comme tel")
    void blockOfAKnownDevice() {
        Browser harold = signIn(firefox());
        harold.post("/api/sign-out");
        onlyEmail();
        block(harold);
        assertThat(readable(onlyEmail())).contains("ont fermé l’accès à votre appareil, Firefox sous Windows");
    }

    @Test
    @DisplayName("SEC-30 : un code faux après le bon mot de passe prévient tout de suite, puis en un résumé")
    void wrongCodeAfterTheRightPassword() {
        Browser thief = chrome();
        givePassword(thief);
        thief.post("/api/sign-in/code", "code", wrongCode());
        Email email = onlyEmail();
        assertThat(email.subject()).isEqualTo("Votre mot de passe est peut-être connu");
        assertThat(readable(email)).contains("Un code faux a suivi votre mot de passe, le 25 décembre à 14 h 05, depuis Chrome sous Linux.");

        thief.post("/api/sign-in/code", "code", wrongCode());
        thief.post("/api/sign-in/code", "backupCode", "AAAA-AAAA");
        assertThat(inbox.read()).isEmpty();
        clock.advance(Duration.ofHours(24));
        assertThat(onlyEmail().subject()).isEqualTo("2 autres codes faux en 24 heures");
    }

    @Test
    @DisplayName("SEC-30 : un code juste mais déjà utilisé ne fait pas peur pour rien")
    void usedCodeGivesNoAlert() {
        Browser harold = firefox();
        givePassword(harold);
        String code = nextCode();
        harold.post("/api/sign-in/code", "code", code);
        onlyEmail();
        Browser again = firefox();
        givePassword(again);
        assertThat(again.post("/api/sign-in/code", "code", code).problem()).isEqualTo("USED_CODE");
        assertThat(inbox.read()).isEmpty();
    }

    @Test
    @DisplayName("SEC-30 : chaque réglage de sécurité changé est annoncé")
    void changedSettings() {
        Browser harold = signIn(firefox());
        onlyEmail();
        confirm(harold, "BACKUP_CODES");
        harold.post("/api/security/backup-codes");
        assertThat(onlyEmail().subject()).isEqualTo("Nouveaux codes de secours");

        confirm(harold, "PHONE");
        phone = keyOf(harold.post("/api/security/phone").json());
        harold.post("/api/security/phone/link", "code", nextCode());
        clock.advance(Duration.ofSeconds(30));
        assertThat(onlyEmail().subject()).isEqualTo("Nouveau téléphone relié");

        confirm(harold, "PASSWORD");
        harold.post("/api/security/password", "password", "encore une longue phrase d'essai");
        Email email = onlyEmail();
        assertThat(email.subject()).isEqualTo("Mot de passe changé");
        assertThat(readable(email)).contains("Toutes les sessions sont fermées", "relancez la commande d’accès sur le serveur");
    }

    @Test
    @DisplayName("SEC-30 : un nouveau mot de passe remet le compte des alertes à zéro")
    void newPasswordStartsAgain() {
        block(chrome());
        clock.advance(Duration.ofMinutes(16));
        block(chrome());
        clock.advance(Duration.ofMinutes(16));
        Browser harold = signIn(firefox());
        inbox.read();
        inbox.empty();
        confirm(harold, "PASSWORD");
        harold.post("/api/security/password", "password", "encore une longue phrase d'essai");
        assertThat(inbox.subjects()).containsExactly("Un autre blocage en 24 heures", "Mot de passe changé");
        inbox.empty();
        block(chrome());
        assertThat(onlyEmail().subject()).isEqualTo("Accès bloqué pendant 15 minutes");
    }

    @Test
    @DisplayName("SEC-30, SEC-06 : un accès rétabli prévient aussi l'ancienne adresse")
    void restoredAccessWarnsBothAddresses() {
        createAccount(chrome(), "nouveau@example.com", PASSWORD);
        List<Email> emails = inbox.read();
        assertThat(emails).extracting(Email::subject).containsOnly("Accès à l’administration rétabli");
        assertThat(emails).flatExtracting(Email::recipients).containsExactlyInAnyOrder("nouveau@example.com", EMAIL);
    }

    @Test
    @DisplayName("SEC-30 : une messagerie en panne ne perd aucune alerte")
    void failedEmailsAreSentLater() {
        signIn(firefox());
        // Une adresse que la messagerie refuse, comme lors d'une panne.
        database.sql("update outgoing_email set recipient = 'adresse illisible'").update();
        assertThat(inbox.read()).isEmpty();
        assertThat(database.sql("select attempts from outgoing_email").query(Integer.class).single()).isEqualTo(1);
        database.sql("update outgoing_email set recipient = :email").param("email", EMAIL).update();
        assertThat(inbox.read()).isEmpty();
        clock.advance(Duration.ofMinutes(1));
        assertThat(onlyEmail().subject()).isEqualTo("Connexion depuis un nouvel appareil");
    }
}

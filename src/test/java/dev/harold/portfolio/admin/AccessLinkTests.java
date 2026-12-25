package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;

class AccessLinkTests extends AdminTest {

    @Autowired
    private AccessLinkCommand command;

    private String linkFromTheCommand() {
        var output = new ByteArrayOutputStream();
        command.run(new PrintStream(output, true, StandardCharsets.UTF_8));
        String[] lines = output.toString(StandardCharsets.UTF_8).strip().split("\\R");
        assertThat(lines[0]).isEqualTo("Ouvrez ce lien dans les 15 minutes. Il ne sert qu'une fois :");
        assertThat(lines[1]).matches("http://127\\.0\\.0\\.1/acces#[A-Za-z0-9_-]{43}");
        return lines[1].substring(lines[1].indexOf('#') + 1);
    }

    private String open(Browser browser, String token) {
        browser.session();
        var answer = browser.post("/api/access-link", "token", token);
        return answer.status() == 204 ? "OPEN" : answer.problem();
    }

    @Test
    @DisplayName("SEC-06 : le lien de la commande ouvre les réglages une seule fois")
    void linkWorksOnce() {
        String token = linkFromTheCommand();
        assertThat(open(firefox(), token)).isEqualTo("OPEN");
        assertThat(open(firefox(), token)).isEqualTo("LINK_EXPIRED");
        assertThat(open(firefox(), "un-jeton-invente")).isEqualTo("LINK_EXPIRED");
        assertThat(open(firefox(), "")).isEqualTo("LINK_EXPIRED");
    }

    @Test
    @DisplayName("SEC-06 : le lien expire après 15 minutes, et un nouveau lien annule l'ancien")
    void linkExpires() {
        String token = linkFromTheCommand();
        clock.advance(Duration.ofMinutes(15));
        assertThat(open(firefox(), token)).isEqualTo("LINK_EXPIRED");

        String replaced = linkFromTheCommand();
        String current = linkFromTheCommand();
        assertThat(open(firefox(), replaced)).isEqualTo("LINK_EXPIRED");
        clock.advance(Duration.ofMinutes(15).minusSeconds(1));
        assertThat(open(firefox(), current)).isEqualTo("OPEN");
    }

    @Test
    @DisplayName("SEC-06 : le lien n'ouvre que les réglages, jamais l'administration")
    void linkDoesNotOpenTheAdministration() {
        createAccount();
        Browser browser = firefox();
        openLink(browser);
        assertThat(browser.get("/api/security").status()).isEqualTo(401);
        assertThat(browser.get("/articles").header("Location")).endsWith("/connexion");
        assertThat(browser.post("/api/security/backup-codes").status()).isEqualTo(401);
    }

    @Test
    @DisplayName("SEC-06, choix 9 : rien ne change avant le dernier écran")
    void abandonedLinkChangesNothing() {
        createAccount();
        Browser harold = signIn(firefox());
        Browser other = chrome();
        openLink(other);
        assertThat(other.post("/api/setup/finish").problem()).isEqualTo("MISSING");
        byte[] otherPhone = keyOf(other.post("/api/setup/password", "email", "autre@example.com", "password", "une phrase très différente").json());
        assertThat(other.post("/api/setup/finish").problem()).isEqualTo("MISSING");
        assertThat(other.post("/api/setup/phone", "code", codeOf(otherPhone)).status()).isEqualTo(200);

        assertThat(harold.get("/api/security").status()).isEqualTo(200);
        clock.advance(Duration.ofSeconds(30));
        signIn(chrome());
    }

    @Test
    @DisplayName("SEC-06 : un accès rétabli ferme les sessions, oublie les appareils et remplace tout")
    void restoredAccessReplacesEverything() {
        createAccount();
        byte[] formerPhone = phone;
        var formerCodes = backupCodes;
        Browser former = signIn(firefox());

        createAccount(chrome(), "nouveau@example.com", "une phrase très différente");
        assertThat(former.get("/api/security").status()).isEqualTo(401);
        assertThat(former.session().path("closing").asString()).isEqualTo("ACCESS_CHANGED");
        assertThat(database.sql("select count(*) from known_device").query(Integer.class).single()).isZero();
        // A-01 : il n'y a toujours qu'un compte.
        assertThat(database.sql("select email from administrator").query(String.class).list()).containsExactly("nouveau@example.com");

        assertThat(tryPassword(former, PASSWORD).problem()).isEqualTo("CREDENTIALS");
        Browser browser = firefox();
        browser.session();
        assertThat(browser.post("/api/sign-in/password", "email", "nouveau@example.com", "password", "une phrase très différente").status()).isEqualTo(204);
        browser.session();
        assertThat(browser.post("/api/sign-in/code", "code", codeOf(formerPhone)).problem()).isEqualTo("WRONG_CODE");
        assertThat(browser.post("/api/sign-in/code", "backupCode", formerCodes.getFirst()).problem()).isEqualTo("WRONG_CODE");
        assertThat(browser.post("/api/sign-in/code", "code", nextCode()).status()).isEqualTo(204);
    }

    @Test
    @DisplayName("SEC-06 : un accès rétabli rouvre une connexion bloquée")
    void restoredAccessUnblocks() {
        createAccount();
        for (int i = 0; i < 5; i++) {
            tryPassword(chrome(), WRONG_PASSWORD);
        }
        createAccount(firefox(), EMAIL, PASSWORD);
        signIn(firefox());
    }

    @Test
    @DisplayName("SEC-01 : le premier écran refuse un mot de passe trop court ou volé")
    void firstPasswordFollowsTheRules() {
        Browser browser = firefox();
        openLink(browser);
        assertThat(browser.post("/api/setup/password", "email", EMAIL, "password", "quatorze signe").problem()).isEqualTo("TOO_SHORT");
        assertThat(browser.post("/api/setup/password", "email", EMAIL).json().path("missing").asInt()).isEqualTo(15);
        assertThat(browser.post("/api/setup/password", "email", EMAIL, "password", "123456789012345").problem()).isEqualTo("STOLEN");
    }

    @ParameterizedTest
    @DisplayName("Choix 8 : une adresse e-mail incomplète est refusée")
    @ValueSource(strings = {"", "harold", "harold@", "harold@example", "@example.com", "harold @example.com", "a@example.com, b@example.com", "a@example.com\nBcc: b@example.com"})
    void refusesIncompleteEmails(String email) {
        Browser browser = firefox();
        openLink(browser);
        assertThat(browser.post("/api/setup/password", "email", email, "password", PASSWORD).problem()).isEqualTo("EMAIL_INCOMPLETE");
    }

    @Test
    @DisplayName("A-02 : le téléphone doit donner un code juste avant d'être relié")
    void phoneMustGiveARightCode() {
        Browser browser = firefox();
        openLink(browser);
        assertThat(browser.post("/api/setup/phone", "code", "123456").problem()).isEqualTo("MISSING");
        phone = keyOf(browser.post("/api/setup/password", "email", EMAIL, "password", PASSWORD).json());
        assertThat(browser.post("/api/setup/phone", "code", wrongCode()).problem()).isEqualTo("WRONG_CODE");
        assertThat(browser.post("/api/setup/phone").problem()).isEqualTo("WRONG_CODE");
        assertThat(browser.post("/api/setup/finish").problem()).isEqualTo("MISSING");
    }
}

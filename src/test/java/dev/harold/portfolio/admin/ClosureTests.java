package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** SEC-32 : fermer l'administration en cas d'incident, puis la rouvrir. */
class ClosureTests extends AdminTest {

    @Autowired
    private CloseAdministrationCommand command;

    private String close() {
        var screen = new ByteArrayOutputStream();
        command.run(new PrintStream(screen, true, StandardCharsets.UTF_8));
        return screen.toString(StandardCharsets.UTF_8);
    }

    @Test
    @DisplayName("SEC-32 : la commande coupe les sessions et refuse un mot de passe juste. Le site public reste ouvert")
    void closes() {
        createAccount();
        Browser harold = signIn(firefox());
        Browser halfway = chrome();
        givePassword(halfway);

        assertThat(close()).contains("fermée", "access-link");
        assertThat(harold.get("/api/articles").status()).isEqualTo(401);
        assertThat(halfway.post("/api/sign-in/code", "code", nextCode()).status()).isEqualTo(401);
        for (int i = 0; i < 7; i++) {
            Browser.Answer answer = tryPassword(harold, i % 2 == 0 ? PASSWORD : WRONG_PASSWORD);
            assertThat(answer.status()).isEqualTo(tryPassword(chrome(), WRONG_PASSWORD).status());
            assertThat(answer.body()).isEqualTo("{\"problem\":\"CLOSED\"}");
        }
        assertThat(visitor().get("/fr").status()).isEqualTo(200);
        // Personne n'est entré, personne n'est bloqué, et les essais tiennent sur une ligne par appareil.
        assertThat(inbox.read()).noneMatch(email -> email.subject().contains("bloqué"));
        assertThat(database.sql("select count(*) from journal where action = 'REFUSED_WHILE_CLOSED'").query(Integer.class).single()).isEqualTo(2);
        assertThat(database.sql("select count(*) from journal where action = 'ACCESS_CLOSED'").query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    @DisplayName("SEC-32 : un lien d'accès créé ou ouvert avant la fermeture ne la rouvre pas")
    void formerLinksAreUseless() {
        createAccount();
        String unused = links.create();
        Browser unusedLink = chrome();
        unusedLink.session();
        assertThat(unusedLink.post("/api/access-link", "token", unused).status()).isEqualTo(204);
        String second = links.create();
        clock.advance(Duration.ofSeconds(1));
        close();
        assertThat(unusedLink.post("/api/setup/password", "email", EMAIL, "password", PASSWORD).status()).isEqualTo(401);
        Browser late = firefox();
        late.session();
        assertThat(late.post("/api/access-link", "token", second).body()).contains("LINK_EXPIRED");
    }

    @Test
    @DisplayName("SEC-32 : la commande d'accès la rouvre, avec de nouveaux accès")
    void opensAgain() {
        createAccount();
        close();
        clock.advance(Duration.ofMinutes(1));
        createAccount(firefox(), EMAIL, "encore une autre phrase inventée");
        assertThat(tryPassword(firefox(), PASSWORD).body()).contains("CREDENTIALS");
        assertThat(tryPassword(firefox(), "encore une autre phrase inventée").status()).isEqualTo(204);
    }

    @Test
    @DisplayName("SEC-32 : la commande marche aussi avant le premier accès")
    void closesWithoutAccount() {
        String link = links.create();
        close();
        Browser late = firefox();
        late.session();
        assertThat(late.post("/api/access-link", "token", link).body()).contains("LINK_EXPIRED");
    }
}

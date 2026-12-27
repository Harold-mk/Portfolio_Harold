package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SessionTests extends AdminTest {

    private static final String SESSION = "session";

    @BeforeEach
    void account() {
        createAccount();
    }

    @Test
    @DisplayName("SEC-04 : 30 minutes sans activité ferment la session")
    void closesAfterInactivity() {
        Browser harold = signIn(firefox());
        clock.advance(Duration.ofMinutes(29));
        assertThat(harold.get("/api/security").status()).isEqualTo(200);
        clock.advance(Duration.ofMinutes(29));
        assertThat(harold.get("/api/security").status()).isEqualTo(200);
        clock.advance(Duration.ofMinutes(30));
        assertThat(harold.get("/api/security").status()).isEqualTo(401);
        // La page de connexion dit pourquoi, une seule fois.
        assertThat(harold.session().path("closing").asString()).isEqualTo("INACTIVITY");
        assertThat(harold.session().path("closing").isNull()).isTrue();
    }

    @Test
    @DisplayName("SEC-04 : 12 heures ferment la session, même active")
    void closesAfterTwelveHours() {
        Browser harold = signIn(firefox());
        for (int minutes = 0; minutes < 12 * 60 - 20; minutes += 20) {
            clock.advance(Duration.ofMinutes(20));
            assertThat(harold.post("/api/session/extend").status()).isEqualTo(204);
        }
        clock.advance(Duration.ofMinutes(20));
        assertThat(harold.post("/api/session/extend").status()).isEqualTo(401);
        assertThat(harold.session().path("closing").asString()).isEqualTo("TOO_LONG");
    }

    @Test
    @DisplayName("SEC-04 : un nouveau mot de passe ferme toutes les sessions")
    void newPasswordClosesEverySession() {
        Browser here = signIn(firefox());
        Browser elsewhere = signIn(chrome());
        Browser halfway = chrome();
        givePassword(halfway);

        confirm(here, "PASSWORD");
        assertThat(here.post("/api/security/password", "password", "encore une longue phrase d'essai").status()).isEqualTo(204);

        assertThat(here.get("/api/security").status()).isEqualTo(401);
        assertThat(elsewhere.get("/api/security").status()).isEqualTo(401);
        assertThat(elsewhere.session().path("closing").asString()).isEqualTo("ACCESS_CHANGED");
        assertThat(halfway.post("/api/sign-in/code", "code", nextCode()).status()).isEqualTo(401);
        // L'ancien mot de passe ne sert plus, le nouveau oui.
        assertThat(tryPassword(here, PASSWORD).problem()).isEqualTo("CREDENTIALS");
        assertThat(tryPassword(here, "encore une longue phrase d'essai").status()).isEqualTo(204);
    }

    @Test
    @DisplayName("SEC-04 : la session change à chaque étape, et l'ancienne ne vaut plus rien")
    void sessionChangesAtEachStep() {
        Browser browser = firefox();
        browser.session();
        String visitor = browser.cookies.get(SESSION);
        givePassword(browser);
        String halfway = browser.cookies.get(SESSION);
        assertThat(browser.post("/api/sign-in/code", "code", nextCode()).status()).isEqualTo(204);
        String signedIn = browser.cookies.get(SESSION);
        assertThat(signedIn).isNotEqualTo(halfway).isNotEqualTo(visitor);
        assertThat(halfway).isNotEqualTo(visitor);

        // SEC-33 : confirmer son mot de passe est une nouvelle connexion. La session change donc encore.
        clock.advance(Duration.ofSeconds(30));
        browser.session();
        confirm(browser, "PASSWORD");
        assertThat(browser.cookies.get(SESSION)).isNotEqualTo(signedIn);
        assertThat(browser.get("/api/security").status()).isEqualTo(200);

        for (String old : new String[] {visitor, halfway, signedIn}) {
            Browser thief = firefox();
            thief.cookies.put(SESSION, old);
            assertThat(thief.get("/api/security").status()).isEqualTo(401);
        }
    }

    @Test
    @DisplayName("SEC-04 : aucun script ne lit les cookies, et ils ne partent pas vers un autre site")
    void cookiesAreProtected() {
        Browser browser = firefox();
        assertThat(browser.get("/api/session").header("Set-Cookie")).contains(SESSION, "HttpOnly", "SameSite=Strict", "Path=/");
        browser.session();
        givePassword(browser);
        assertThat(browser.post("/api/sign-in/code", "code", nextCode()).header("Set-Cookie"))
                .contains("device=", "Max-Age=7776000", "HttpOnly", "SameSite=Strict");
    }

    @Test
    @DisplayName("Q-04 : demander l'état de la session ne la prolonge pas, rester connecté la prolonge")
    void onlyAnActionExtendsTheSession() {
        Browser harold = signIn(firefox());
        harold.post("/api/session/extend");
        clock.advance(Duration.ofMinutes(28));
        assertThat(harold.session().path("inactiveIn").asInt()).isEqualTo(120);
        assertThat(harold.session().path("inactiveIn").asInt()).isEqualTo(120);
        assertThat(harold.post("/api/session/extend").status()).isEqualTo(204);
        assertThat(harold.session().path("inactiveIn").asInt()).isEqualTo(1800);
    }

    @Test
    @DisplayName("U-09 : se déconnecter ferme la session sur le serveur")
    void signOutClosesTheSession() {
        Browser harold = signIn(firefox());
        String session = harold.cookies.get(SESSION);
        assertThat(harold.post("/api/sign-out").status()).isEqualTo(204);
        harold.cookies.put(SESSION, session);
        assertThat(harold.get("/api/security").status()).isEqualTo(401);
    }
}

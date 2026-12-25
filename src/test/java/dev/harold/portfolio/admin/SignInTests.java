package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import java.time.Duration;
import java.util.Locale;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SignInTests extends AdminTest {

    @BeforeEach
    void account() {
        createAccount();
    }

    @Test
    @DisplayName("A-02, U-09 : l'administration s'ouvre avec le mot de passe, puis un code")
    void needsThePasswordThenACode() {
        Browser browser = firefox();
        assertThat(browser.step()).isEqualTo("SIGNED_OUT");
        givePassword(browser);
        // Le mot de passe seul n'ouvre rien.
        assertThat(browser.get("/api/security").status()).isEqualTo(401);
        assertThat(browser.get("/articles").header("Location")).endsWith("/connexion");

        assertThat(browser.post("/api/sign-in/code", "code", nextCode()).status()).isEqualTo(204);
        assertThat(browser.step()).isEqualTo("SIGNED_IN");
        assertThat(browser.get("/api/security").status()).isEqualTo(200);
        assertThat(browser.get("/articles").status()).isEqualTo(200);
        assertThat(browser.get("/").header("Location")).endsWith("/articles");
    }

    @Test
    @DisplayName("A-01 : l'e-mail ignore les majuscules et les espaces autour")
    void emailIsForgiving() {
        Browser browser = firefox();
        browser.session();
        assertThat(browser.post("/api/sign-in/password", "email", " " + EMAIL.toUpperCase(Locale.ROOT) + " ", "password", PASSWORD).status()).isEqualTo(204);
    }

    @Test
    @DisplayName("A-01, U-09 : une erreur ne dit pas lequel de l'e-mail ou du mot de passe est faux")
    void doesNotTellWhichOneIsWrong() {
        Browser browser = firefox();
        browser.session();
        Answer wrongPassword = browser.post("/api/sign-in/password", "email", EMAIL, "password", WRONG_PASSWORD);
        Answer wrongEmail = browser.post("/api/sign-in/password", "email", "autre@example.com", "password", PASSWORD);

        assertThat(wrongPassword.status()).isEqualTo(422).isEqualTo(wrongEmail.status());
        assertThat(wrongPassword.body()).isEqualTo("{\"problem\":\"CREDENTIALS\",\"remaining\":4}");
        assertThat(wrongEmail.body()).isEqualTo("{\"problem\":\"CREDENTIALS\",\"remaining\":3}");
    }

    @Test
    @DisplayName("A-01 : sans compte, la réponse est la même")
    void doesNotTellThatThereIsNoAccount() {
        database.sql("delete from administrator").update();
        assertThat(tryPassword(firefox(), PASSWORD).body()).isEqualTo("{\"problem\":\"CREDENTIALS\",\"remaining\":4}");
    }

    @Test
    @DisplayName("A-02 : un mauvais code et un code déjà utilisé sont refusés")
    void refusesWrongAndUsedCodes() {
        Browser harold = firefox();
        givePassword(harold);
        assertThat(harold.post("/api/sign-in/code", "code", wrongCode()).problem()).isEqualTo("WRONG_CODE");
        String code = nextCode();
        assertThat(harold.post("/api/sign-in/code", "code", code).status()).isEqualTo(204);

        // Le même code, dans la même demi-minute, depuis un autre navigateur.
        Browser thief = chrome();
        givePassword(thief);
        assertThat(thief.post("/api/sign-in/code", "code", code).problem()).isEqualTo("USED_CODE");
        assertThat(thief.step()).isEqualTo("CODE");

        // Trop vieux, il ne correspond plus à rien.
        clock.advance(Duration.ofMinutes(5));
        assertThat(thief.post("/api/sign-in/code", "code", code).problem()).isEqualTo("WRONG_CODE");
    }

    @Test
    @DisplayName("A-02 : un même code envoyé cinq fois en même temps n'ouvre qu'une session")
    void oneCodeOpensOneSession() throws Exception {
        var browsers = IntStream.range(0, 5).mapToObj(index -> chrome()).peek(this::givePassword).toList();
        String code = nextCode();
        try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
            var statuses = threads.invokeAll(browsers.stream()
                    .<Callable<Integer>>map(browser -> () -> browser.post("/api/sign-in/code", "code", code).status()).toList());
            assertThat(statuses).extracting(Future::resultNow).containsOnlyOnce(204);
        }
    }

    @Test
    @DisplayName("A-02 : chaque code de secours sert une fois")
    void backupCodesWorkOnce() {
        String code = backupCodes.get(3);
        Browser first = firefox();
        givePassword(first);
        assertThat(first.post("/api/sign-in/code", "backupCode", code.toLowerCase(Locale.ROOT).replace("-", " ")).status()).isEqualTo(204);
        assertThat(first.get("/api/security").json().path("backupCodesLeft").asInt()).isEqualTo(9);

        Browser second = chrome();
        givePassword(second);
        assertThat(second.post("/api/sign-in/code", "backupCode", code).problem()).isEqualTo("WRONG_CODE");
        assertThat(second.post("/api/sign-in/code", "backupCode", backupCodes.get(4)).status()).isEqualTo(204);
    }

    @Test
    @DisplayName("U-09 : un champ vide est signalé sans compter comme un essai")
    void emptyFieldsAreNotAttempts() {
        Browser browser = firefox();
        browser.session();
        assertThat(browser.post("/api/sign-in/password", "email", EMAIL, "password", "").problem()).isEqualTo("MISSING");
        assertThat(browser.post("/api/sign-in/password").problem()).isEqualTo("MISSING");
        givePassword(browser);
        assertThat(browser.post("/api/sign-in/code").problem()).isEqualTo("MISSING");
        assertThat(database.sql("select failures from attempt_counter").query(Integer.class).single()).isZero();
    }
}

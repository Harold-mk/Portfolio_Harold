package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class BlockingTests extends AdminTest {

    @BeforeEach
    void account() {
        createAccount();
    }

    private Answer failFiveTimes(Browser browser) {
        for (int remaining = 4; remaining > 0; remaining--) {
            assertThat(tryPassword(browser, WRONG_PASSWORD).json().path("remaining").asInt()).isEqualTo(remaining);
        }
        return tryPassword(browser, WRONG_PASSWORD);
    }

    @Test
    @DisplayName("V-04 : cinq échecs ferment l'accès 15 minutes, et le sixième essai est refusé même juste")
    void fiveFailuresCloseTheAccess() {
        Browser stranger = chrome();
        Answer fifth = failFiveTimes(stranger);
        assertThat(fifth.problem()).isEqualTo("BLOCKED");
        Instant until = Instant.parse(fifth.json().path("until").asString());
        assertThat(until).isEqualTo(clock.instant().plus(Duration.ofMinutes(15)));

        assertThat(tryPassword(stranger, PASSWORD).problem()).isEqualTo("BLOCKED");
        // Un autre navigateur inconnu partage le même compteur : en changer n'aide pas.
        assertThat(tryPassword(firefox(), PASSWORD).problem()).isEqualTo("BLOCKED");

        // Insister ne prolonge pas le blocage.
        clock.advance(Duration.ofMinutes(15).minusSeconds(1));
        assertThat(tryPassword(stranger, PASSWORD).problem()).isEqualTo("BLOCKED");
        clock.advance(Duration.ofSeconds(1));
        signIn(stranger);
    }

    @Test
    @DisplayName("SEC-03 : pendant ce blocage, l'appareil reconnu de Harold entre toujours")
    void knownDeviceStillEnters() {
        Browser harold = signIn(firefox());
        harold.post("/api/sign-out");

        assertThat(failFiveTimes(chrome()).problem()).isEqualTo("BLOCKED");
        signIn(harold);
    }

    @Test
    @DisplayName("SEC-03 : un appareil reconnu a son propre compteur de cinq échecs")
    void knownDeviceHasItsOwnCounter() {
        Browser harold = signIn(firefox());
        harold.post("/api/sign-out");
        assertThat(failFiveTimes(harold).problem()).isEqualTo("BLOCKED");
        assertThat(tryPassword(harold, PASSWORD).problem()).isEqualTo("BLOCKED");
        // Les autres appareils n'en souffrent pas.
        signIn(chrome());
    }

    @Test
    @DisplayName("SEC-03 : un cookie d'appareil inventé, copié sans connexion ou trop vieux ne vaut rien")
    void deviceCookieCannotBeForged() {
        Browser harold = signIn(firefox());
        harold.post("/api/sign-out");
        failFiveTimes(chrome());

        Browser forger = chrome();
        forger.cookies.put("device", "un-jeton-invente");
        assertThat(tryPassword(forger, PASSWORD).problem()).isEqualTo("BLOCKED");

        clock.advance(Duration.ofDays(90));
        failFiveTimes(chrome());
        assertThat(tryPassword(harold, PASSWORD).problem()).isEqualTo("BLOCKED");
    }

    @Test
    @DisplayName("Choix 1 : chaque connexion renouvelle les 90 jours de l'appareil reconnu")
    void eachSignInRenewsTheDevice() {
        Browser harold = signIn(firefox());
        clock.advance(Duration.ofDays(80));
        signIn(harold);
        clock.advance(Duration.ofDays(80));
        failFiveTimes(chrome());
        signIn(harold);
        assertThat(database.sql("select count(*) from known_device").query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    @DisplayName("Choix 2 : les mots de passe et les codes faux comptent ensemble, et le bon mot de passe n'efface rien")
    void passwordsAndCodesShareTheCounter() {
        Browser stranger = chrome();
        tryPassword(stranger, WRONG_PASSWORD);
        tryPassword(stranger, WRONG_PASSWORD);
        givePassword(stranger);
        assertThat(stranger.post("/api/sign-in/code", "code", wrongCode()).json().path("remaining").asInt()).isEqualTo(2);
        givePassword(stranger);
        assertThat(stranger.post("/api/sign-in/code", "backupCode", "AAAA-AAAA").json().path("remaining").asInt()).isEqualTo(1);
        assertThat(stranger.post("/api/sign-in/code", "code", wrongCode()).problem()).isEqualTo("BLOCKED");
        // La session entamée est fermée : le bon code n'aide plus.
        assertThat(stranger.step()).isEqualTo("SIGNED_OUT");
        assertThat(tryPassword(stranger, PASSWORD).problem()).isEqualTo("BLOCKED");
    }

    @Test
    @DisplayName("Choix 2 : cinq confirmations fausses ferment aussi l'accès, et la session")
    void wrongConfirmationsCount() {
        Browser harold = signIn(firefox());
        for (int remaining = 4; remaining > 0; remaining--) {
            Answer refused = harold.post("/api/security/confirmation", "action", "PASSWORD", "password", WRONG_PASSWORD, "code", nextCode());
            assertThat(refused.problem()).isEqualTo("PASSWORD");
            assertThat(refused.json().path("remaining").asInt()).isEqualTo(remaining);
        }
        assertThat(harold.post("/api/security/confirmation", "action", "PASSWORD", "password", PASSWORD, "code", wrongCode()).problem()).isEqualTo("BLOCKED");
        assertThat(harold.step()).isEqualTo("SIGNED_OUT");
    }

    @Test
    @DisplayName("SEC-03 : cent essais lancés au même instant ne passent pas mieux que cinq")
    void burstsAreCounted() throws Exception {
        var browsers = IntStream.range(0, 100).mapToObj(index -> chrome()).toList();
        try (var threads = Executors.newFixedThreadPool(20)) {
            var answers = threads.invokeAll(browsers.stream()
                    .<Callable<String>>map(browser -> () -> tryPassword(browser, WRONG_PASSWORD).problem()).toList());
            assertThat(answers).extracting(Future::resultNow).filteredOn("CREDENTIALS"::equals).hasSizeLessThanOrEqualTo(4);
        }
        assertThat(journal().stream().filter("WRONG_CREDENTIALS"::equals)).hasSize(5);
    }

    @Test
    @DisplayName("V-04 : un échec s'oublie après 15 minutes sans nouvel essai")
    void failuresAreForgotten() {
        Browser stranger = chrome();
        for (int i = 0; i < 4; i++) {
            tryPassword(stranger, WRONG_PASSWORD);
        }
        clock.advance(Duration.ofMinutes(15));
        assertThat(tryPassword(stranger, WRONG_PASSWORD).json().path("remaining").asInt()).isEqualTo(4);
    }
}

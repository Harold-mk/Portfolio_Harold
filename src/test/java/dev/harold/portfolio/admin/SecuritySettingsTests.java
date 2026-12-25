package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class SecuritySettingsTests extends AdminTest {

    private static final String NEW_PASSWORD = "encore une longue phrase d'essai"; // Mot de passe inventé. betterleaks:allow

    private Browser harold;

    @BeforeEach
    void account() {
        createAccount();
        harold = signIn(firefox());
    }

    @ParameterizedTest(name = "{0}")
    @DisplayName("SEC-05 : chaque action sensible est refusée sans confirmation, et avec celle d'une autre action")
    @CsvSource({"/api/security/password, PHONE", "/api/security/phone, PASSWORD", "/api/security/phone/link, BACKUP_CODES", "/api/security/backup-codes, PASSWORD"})
    void sensitiveActionsNeedTheirConfirmation(String path, String otherAction) {
        Answer refused = harold.post(path, "password", NEW_PASSWORD, "code", nextCode());
        assertThat(refused.status()).isEqualTo(403);
        assertThat(refused.problem()).isEqualTo("CONFIRMATION");
        confirm(harold, otherAction);
        assertThat(harold.post(path, "password", NEW_PASSWORD, "code", nextCode()).status()).isEqualTo(403);
    }

    @Test
    @DisplayName("SEC-05 : la confirmation demande le mot de passe et un code")
    void confirmationNeedsBoth() {
        assertThat(harold.post("/api/security/confirmation", "action", "PASSWORD", "password", PASSWORD).problem()).isEqualTo("MISSING");
        assertThat(harold.post("/api/security/confirmation", "action", "PASSWORD", "code", nextCode()).problem()).isEqualTo("MISSING");
        assertThat(harold.post("/api/security/confirmation", "action", "PASSWORD", "password", PASSWORD, "code", wrongCode()).problem()).isEqualTo("WRONG_CODE");
        assertThat(harold.post("/api/security/confirmation", "action", "PASSWORD", "password", WRONG_PASSWORD, "code", nextCode()).problem()).isEqualTo("PASSWORD");
        assertThat(harold.post("/api/security/password", "password", NEW_PASSWORD).status()).isEqualTo(403);
    }

    @Test
    @DisplayName("SEC-05, choix 10 : une confirmation sert une seule fois")
    void confirmationWorksOnce() {
        confirm(harold, "BACKUP_CODES");
        assertThat(harold.post("/api/security/backup-codes").status()).isEqualTo(200);
        assertThat(harold.post("/api/security/backup-codes").status()).isEqualTo(403);
    }

    @ParameterizedTest(name = "{0}")
    @DisplayName("SEC-05, choix 10 : une confirmation ne vaut plus rien après 10 minutes")
    @CsvSource({"/api/security/password, PASSWORD", "/api/security/phone, PHONE", "/api/security/phone/link, PHONE", "/api/security/backup-codes, BACKUP_CODES"})
    void confirmationLastsTenMinutes(String path, String action) {
        confirm(harold, action);
        clock.advance(Duration.ofMinutes(10));
        assertThat(harold.post(path, "password", NEW_PASSWORD, "code", nextCode()).status()).isEqualTo(403);
        assertThat(harold.get("/api/security").status()).isEqualTo(200);
    }

    @Test
    @DisplayName("SEC-01 : un nouveau mot de passe trop court ou volé est refusé, et la confirmation reste valable")
    void newPasswordFollowsTheRules() {
        confirm(harold, "PASSWORD");
        Answer tooShort = harold.post("/api/security/password", "password", "quatorze signe");
        assertThat(tooShort.problem()).isEqualTo("TOO_SHORT");
        assertThat(tooShort.json().path("missing").asInt()).isEqualTo(1);
        assertThat(harold.post("/api/security/password", "password", "123456789012345").problem()).isEqualTo("STOLEN");
        assertThat(harold.post("/api/security/password", "password", NEW_PASSWORD).status()).isEqualTo(204);
    }

    @Test
    @DisplayName("A-02 : créer de nouveaux codes de secours annule les anciens")
    void newBackupCodesCancelTheOldOnes() {
        confirm(harold, "BACKUP_CODES");
        List<String> newCodes = codesOf(harold.post("/api/security/backup-codes").json());
        assertThat(newCodes).doesNotContainAnyElementsOf(backupCodes);

        Browser elsewhere = chrome();
        givePassword(elsewhere);
        assertThat(elsewhere.post("/api/sign-in/code", "backupCode", backupCodes.getFirst()).problem()).isEqualTo("WRONG_CODE");
        assertThat(elsewhere.post("/api/sign-in/code", "backupCode", newCodes.getFirst()).status()).isEqualTo(204);
    }

    @Test
    @DisplayName("Choix 10 : un code de secours remplace le téléphone perdu, et l'ancien téléphone ne sert plus")
    void anotherPhoneReplacesTheLostOne() {
        assertThat(harold.post("/api/security/confirmation", "action", "PHONE", "password", PASSWORD, "backupCode", backupCodes.getFirst()).status()).isEqualTo(204);
        byte[] newPhone = keyOf(harold.post("/api/security/phone").json());
        assertThat(harold.post("/api/security/phone/link", "code", nextCode()).problem()).isEqualTo("WRONG_CODE");
        assertThat(harold.post("/api/security/phone/link", "code", codeOf(newPhone)).status()).isEqualTo(204);
        clock.advance(Duration.ofSeconds(30));

        Browser elsewhere = chrome();
        givePassword(elsewhere);
        assertThat(elsewhere.post("/api/sign-in/code", "code", nextCode()).problem()).isEqualTo("WRONG_CODE");
        assertThat(elsewhere.post("/api/sign-in/code", "code", codeOf(newPhone)).status()).isEqualTo(204);
    }

    @Test
    @DisplayName("A-02 : le code qui relie un téléphone ne sert pas une deuxième fois")
    void linkingCodeIsUsed() {
        confirm(harold, "PHONE");
        byte[] newPhone = keyOf(harold.post("/api/security/phone").json());
        String code = codeOf(newPhone);
        assertThat(harold.post("/api/security/phone/link", "code", code).status()).isEqualTo(204);
        Browser elsewhere = chrome();
        givePassword(elsewhere);
        assertThat(elsewhere.post("/api/sign-in/code", "code", code).problem()).isEqualTo("USED_CODE");
    }

    @Test
    @DisplayName("Réglages : les dates et le nombre de codes restants sont exacts")
    void showsTheCurrentState() {
        var before = harold.get("/api/security").json();
        assertThat(before.path("backupCodesLeft").asInt()).isEqualTo(10);
        assertThat(before.path("backupCodesTotal").asInt()).isEqualTo(10);
        clock.advance(Duration.ofMinutes(20));
        confirm(harold, "PHONE");
        byte[] newPhone = keyOf(harold.post("/api/security/phone").json());
        harold.post("/api/security/phone/link", "code", codeOf(newPhone));
        var after = harold.get("/api/security").json();
        assertThat(after.path("phoneLinkedAt").asString()).isEqualTo(clock.instant().toString());
        assertThat(after.path("passwordChangedAt").asString()).isEqualTo(before.path("passwordChangedAt").asString());
    }
}

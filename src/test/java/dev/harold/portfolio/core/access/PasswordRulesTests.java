package dev.harold.portfolio.core.access;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PasswordRulesTests {

    private final PasswordRules rules = new PasswordRules();

    @Test
    @DisplayName("SEC-01 : 14 caractères sont refusés, 15 sont acceptés")
    void countsCharacters() {
        assertThat(rules.problemWith("quatorze signe")).contains(new PasswordProblem.TooShort(1));
        assertThat(rules.problemWith("")).contains(new PasswordProblem.TooShort(15));
        assertThat(rules.problemWith("quinze signes !")).isEmpty();
        // Un emoji compte pour un caractère, même s'il en occupe deux en mémoire.
        assertThat(rules.problemWith("😀".repeat(14))).contains(new PasswordProblem.TooShort(1));
    }

    @ParameterizedTest
    @DisplayName("SEC-01 : un mot de passe volé est refusé, même avec des majuscules")
    @ValueSource(strings = {"123456789012345", "1qaz2wsx3edc4rfv", "1QAZ2WSX3EDC4RFV", "passwordpassword"})
    void refusesStolenPasswords(String password) {
        assertThat(rules.problemWith(password)).contains(new PasswordProblem.Stolen());
    }

    @Test
    @DisplayName("SEC-01 : une lettre accentuée est la même, quelle que soit la façon de l'écrire")
    void acceptsBothFormsOfAccents() {
        assertThat(PasswordRules.normalize("e\u0301te\u0301")).isEqualTo("été");
    }
}

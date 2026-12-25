package dev.harold.portfolio.core.access;

/** La deuxième preuve, après le mot de passe (A-02). */
public sealed interface SecondFactor {

    record AppCode(String digits) implements SecondFactor {
    }

    record BackupCode(String text) implements SecondFactor {
    }
}

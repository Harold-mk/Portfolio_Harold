package dev.harold.portfolio.core.access;

/** Pourquoi un nouveau mot de passe est refusé (SEC-01). */
public sealed interface PasswordProblem {

    /** @param missing nombre de caractères qui manquent */
    record TooShort(int missing) implements PasswordProblem {
    }

    record Stolen() implements PasswordProblem {
    }
}

package dev.harold.portfolio.admin;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;

/**
 * Pourquoi une action est refusée. L'écran en fait une phrase.
 *
 * @param problem   nom du problème
 * @param remaining nombre d'essais qui restent
 * @param missing   nombre de caractères qui manquent
 * @param until     fin du blocage
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
record Problem(String problem, Integer remaining, Integer missing, Instant until) {

    static Problem of(String problem) {
        return new Problem(problem, null, null, null);
    }

    static Problem refused(String problem, int remaining) {
        return new Problem(problem, remaining, null, null);
    }

    static Problem tooShort(int missing) {
        return new Problem("TOO_SHORT", null, missing, null);
    }

    static Problem blocked(Instant until) {
        return new Problem("BLOCKED", null, null, until);
    }
}

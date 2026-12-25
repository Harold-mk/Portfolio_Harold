package dev.harold.portfolio.admin;

import com.fasterxml.jackson.annotation.JsonInclude;
import dev.harold.portfolio.core.MissingText;
import java.time.Instant;
import java.util.List;

/**
 * Pourquoi une action est refusée. L'écran en fait une phrase.
 *
 * @param problem   nom du problème
 * @param remaining nombre d'essais qui restent
 * @param missing   nombre de caractères qui manquent
 * @param until     fin du blocage
 * @param count     poids en octets ou nombre de pixels d'un fichier refusé
 * @param uses      contenus qui empêchent ce changement
 * @param fields    champs vides ou non traduits, qui empêchent une mise en ligne
 * @param changedAt heure de l'enregistrement fait sur un autre appareil
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
record Problem(String problem, Integer remaining, Integer missing, Instant until, Long count, List<String> uses, List<MissingText> fields,
               Instant changedAt) {

    static Problem of(String problem) {
        return new Problem(problem, null, null, null, null, null, null, null);
    }

    static Problem refused(String problem, int remaining) {
        return new Problem(problem, remaining, null, null, null, null, null, null);
    }

    static Problem tooShort(int missing) {
        return new Problem("TOO_SHORT", null, missing, null, null, null, null, null);
    }

    static Problem blocked(Instant until) {
        return new Problem("BLOCKED", null, null, until, null, null, null, null);
    }

    static Problem refusedFile(String problem, Long count) {
        return new Problem(problem, null, null, null, count, null, null, null);
    }

    static Problem used(List<String> uses) {
        return new Problem("USED", null, null, null, null, uses, null, null);
    }

    static Problem refusedChange(String problem, List<String> uses) {
        return new Problem(problem, null, null, null, null, uses, null, null);
    }

    static Problem incomplete(List<MissingText> fields) {
        return new Problem("INCOMPLETE", null, null, null, null, null, fields, null);
    }

    static Problem changedElsewhere(Instant changedAt) {
        return new Problem("CHANGED_ELSEWHERE", null, null, null, null, null, null, changedAt);
    }
}

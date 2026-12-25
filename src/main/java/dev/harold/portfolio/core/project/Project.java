package dev.harold.portfolio.core.project;

import dev.harold.portfolio.core.Language;
import java.time.Instant;
import java.util.UUID;

/**
 * Un projet, avec son brouillon et sa copie en ligne (R-19).
 *
 * @param published  ce que montre le site, ou rien
 * @param slugFr     la fin de son adresse en français, fixée à la première mise en ligne
 * @param homePlace  sa place sur l'accueil, de 1 à 3, ou 0
 * @param homeChoice la place demandée, qui attend la prochaine mise en ligne
 * @param version    augmente à chaque enregistrement
 */
public record Project(UUID id, ProjectContent draft, ProjectContent published, String slugFr, String slugEn, int homePlace, Integer homeChoice,
                      int version, Instant createdAt, Instant changedAt) {

    public enum Status { DRAFT, ONLINE, CHANGED }

    public Status status() {
        if (published == null) {
            return Status.DRAFT;
        }
        return published.equals(draft) && wantedHomePlace() == homePlace ? Status.ONLINE : Status.CHANGED;
    }

    /** La place que Harold voit dans l'éditeur. */
    public int wantedHomePlace() {
        return homeChoice == null ? homePlace : homeChoice;
    }

    public String slug(Language language) {
        return language == Language.FRENCH ? slugFr : slugEn;
    }
}

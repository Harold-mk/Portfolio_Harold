package dev.harold.portfolio.publicsite;

import java.util.List;
import java.util.UUID;

/**
 * Réalisations dans une langue (P-04, P-05, P-07). Un bloc vide ne s'affiche pas.
 *
 * @param filters     les catégories qui ont un projet en ligne
 * @param projects    du plus récent au plus ancien
 * @param experiences du présent vers le passé
 * @param open        la note « ici, votre entreprise ? », absente quand la recherche est masquée
 * @param openFrom    à partir de quand, ou rien
 */
public record WorkPage(Words title, Words phrase, List<Filter> filters, List<ProjectCard> projects, List<Career.Stage> experiences, boolean open, Words openFrom) {

    /** @param formula écrite à la main quand la catégorie est choisie, ou rien */
    public record Filter(UUID id, String name, String formula) {
    }
}

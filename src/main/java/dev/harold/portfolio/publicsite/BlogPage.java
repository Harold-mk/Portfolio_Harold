package dev.harold.portfolio.publicsite;

import java.util.List;
import java.util.UUID;

/**
 * La page Blog dans une langue (U-08).
 *
 * @param filters les étiquettes qui ont un article en ligne, dans l'ordre de l'administration (B-03)
 * @param latest  le dernier article, montré en grand, ou rien
 * @param months  tous les articles, du plus récent au plus ancien. Le dernier y est aussi, caché : il y reparaît pendant un tri
 */
public record BlogPage(Words title, Words phrase, List<Filter> filters, ArticleCard latest, List<Month> months) {

    /** Huit articles à l'arrivée, puis huit de plus à chaque clic. */
    static final int STEP = 8;

    public record Filter(UUID id, String name) {
    }

    /** @param name « Décembre » */
    public record Month(String name, String year, List<Row> articles) {

        /** Sans tri, ce mois ne montre que le dernier article, déjà en grand. */
        public boolean isLatestOnly() {
            return articles.stream().allMatch(Row::latest);
        }
    }

    /**
     * @param latest il est déjà montré en grand
     * @param later  il attend le bouton « Afficher plus d'articles »
     */
    public record Row(ArticleCard card, boolean latest, boolean later) {
    }
}

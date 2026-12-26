package dev.harold.portfolio.publicsite;

import java.util.List;

/**
 * L'accueil dans une langue (P-01, P-02). Un bloc vide ne s'affiche pas.
 *
 * @param search   la recherche de stage et d'alternance, ou rien si Harold la masque
 * @param hasCv    un CV est rangé dans l'administration
 * @param goal     « Mon projet », en deux temps, ou rien
 * @param domains  les domaines qui contiennent une compétence
 * @param featured les projets phares, trois au plus (V-10)
 * @param articles les derniers articles, trois au plus (V-09)
 */
public record HomePage(Words title, Words phrase, Words search, boolean hasCv, Words goal, List<DomainLine> domains, List<ProjectCard> featured,
                       List<ArticleCard> articles) {

    static final int FEATURED = 3;
    static final int LATEST_ARTICLES = 3;

    /** @param formula sa formule, ou rien */
    public record DomainLine(String name, String formula) {
    }

    /** « Je suis Harold. » tient sur une ligne. Un titre plus long s'écrit plus petit. */
    public boolean isLong() {
        return title.text().length() > 18;
    }

    /** La note « top-k, k = 3 » n'est vraie qu'avec trois projets. */
    public boolean isFull() {
        return featured.size() == FEATURED;
    }
}

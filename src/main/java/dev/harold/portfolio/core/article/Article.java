package dev.harold.portfolio.core.article;

import java.time.Instant;
import java.util.UUID;

/**
 * Un article, avec son brouillon et sa copie en ligne (R-19).
 *
 * @param published   ce que montre le site, ou rien
 * @param slug        la fin de son adresse, la même dans les deux langues, fixée à la première mise en ligne
 * @param publishedAt sa première mise en ligne. Une mise à jour ou un retrait ne la change pas
 * @param version     augmente à chaque enregistrement
 */
public record Article(UUID id, ArticleContent draft, ArticleContent published, String slug, Instant publishedAt, int version, Instant createdAt,
                      Instant changedAt) {

    public enum Status { DRAFT, ONLINE, CHANGED }

    public Status status() {
        if (published == null) {
            return Status.DRAFT;
        }
        return published.equals(draft) ? Status.ONLINE : Status.CHANGED;
    }

    /** Son titre, ou un nom pour la liste et le journal. */
    public String name() {
        return draft.title().isBlank() ? "Article sans titre" : draft.title().strip();
    }
}

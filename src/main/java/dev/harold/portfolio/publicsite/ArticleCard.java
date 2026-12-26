package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.article.TagDrawing;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Un article dans une liste (U-08). Son titre, sa phrase et ses étiquettes restent en français.
 *
 * @param kinds   les identifiants de ses étiquettes, pour les filtres
 * @param tags    leurs noms, à la suite
 * @param drawing le dessin de sa première étiquette
 * @param isoDate sa date pour les machines, « 2026-12-18 »
 * @param day     « 18 décembre »
 * @param date    « 18 décembre 2026 »
 * @param recent  R-20 : il porte la mention « nouveau »
 * @param cover   son image de couverture
 */
public record ArticleCard(String path, String title, String phrase, List<UUID> kinds, String tags, TagDrawing drawing, String isoDate, String day, String date,
                          int minutes, boolean recent, Shot cover) {

    public String filters() {
        return kinds.stream().map(UUID::toString).collect(Collectors.joining(" "));
    }
}

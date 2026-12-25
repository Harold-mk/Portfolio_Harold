package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.project.Drawing;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Un projet dans une liste (P-05).
 *
 * @param kinds      les identifiants de ses catégories, pour les filtres
 * @param categories leurs noms, à la suite
 * @param date       « octobre 2026 »
 * @param image      son image, ou rien
 * @param drawing    le dessin de sa catégorie, s'il n'a pas d'image
 */
public record ProjectCard(UUID id, String path, Words title, Words phrase, List<UUID> kinds, String categories, String date, Shot image, Drawing drawing) {

    public String filters() {
        return kinds.stream().map(UUID::toString).collect(Collectors.joining(" "));
    }
}

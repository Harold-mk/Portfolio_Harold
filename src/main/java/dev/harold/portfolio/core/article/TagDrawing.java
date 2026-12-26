package dev.harold.portfolio.core.article;

import java.util.Locale;

/** Les dessins d'une étiquette. Ils accompagnent un article dans une liste. */
public enum TagDrawing {
    LEARNING,
    INTELLIGENCE,
    FINANCE,
    NEWS,
    TIPS;

    /** Son nom dans le fichier des dessins. */
    public String code() {
        return name().toLowerCase(Locale.ROOT);
    }
}

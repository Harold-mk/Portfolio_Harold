package dev.harold.portfolio.core.project;

/** Les dessins d'une catégorie. Ils remplacent l'image d'un projet qui n'en a pas. */
public enum Drawing {
    LEARNING(true),
    INTELLIGENCE(false),
    DEVELOPMENT(true),
    FINANCE(false),
    PLAIN(true);

    private final boolean light;

    Drawing(boolean light) {
        this.light = light;
    }

    /** Son nom dans le fichier des dessins. */
    public String code() {
        return name().toLowerCase();
    }

    /** Les autres se posent sur un fond sombre. */
    public boolean isLight() {
        return light;
    }
}

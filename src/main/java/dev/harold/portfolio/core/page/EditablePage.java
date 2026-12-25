package dev.harold.portfolio.core.page;

import java.util.ArrayList;
import java.util.List;

/** Les pages dont Harold écrit les textes, avec leurs champs dans l'ordre de l'écran. Les pages légales arrivent à l'étape 8. */
public enum EditablePage {

    HOME("Accueil", EditablePage.SEARCH, "goal.text"),
    ABOUT("À propos", "story.text", "values.rigour", "values.excellence", "values.sharing", "values.curiosity"),
    WORK("Réalisations"),
    BLOG("Blog"),
    CONTACT("Contact");

    /** La recherche de stage ou d'alternance, que Harold peut masquer. */
    static final String SEARCH = "search.phrase";

    public static final String TITLE = "top.title";
    public static final String GOOGLE_TITLE = "google.title";
    public static final String GOOGLE_DESCRIPTION = "google.description";

    private final String title;
    private final List<String> fields;

    /** @param own les champs que les autres pages n'ont pas */
    EditablePage(String title, String... own) {
        this.title = title;
        var all = new ArrayList<>(List.of(TITLE, "top.phrase"));
        all.addAll(List.of(own));
        all.addAll(List.of(GOOGLE_TITLE, GOOGLE_DESCRIPTION));
        this.fields = List.copyOf(all);
    }

    /** Son nom dans l'administration. */
    public String title() {
        return title;
    }

    public List<String> fields() {
        return fields;
    }
}

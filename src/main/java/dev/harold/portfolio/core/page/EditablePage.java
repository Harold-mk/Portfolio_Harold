package dev.harold.portfolio.core.page;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/** Les pages dont Harold écrit les textes, avec leurs champs dans l'ordre de l'écran. Les pages légales arrivent à l'étape 8. */
public enum EditablePage {

    HOME("Accueil", EditablePage.SEARCH, EditablePage.GOAL),
    ABOUT("À propos", EditablePage.STORY, EditablePage.VALUES + "rigour", EditablePage.VALUES + "excellence", EditablePage.VALUES + "sharing", EditablePage.VALUES + "curiosity",
            EditablePage.INTERNSHIP + EditablePage.VALUE, EditablePage.INTERNSHIP + EditablePage.DETAIL, EditablePage.APPRENTICESHIP + EditablePage.VALUE,
            EditablePage.APPRENTICESHIP + EditablePage.DETAIL, EditablePage.SECTORS + EditablePage.VALUE, EditablePage.SECTORS + EditablePage.DETAIL),
    WORK("Réalisations"),
    BLOG("Blog"),
    CONTACT("Contact");

    /** La recherche de stage ou d'alternance, que Harold peut masquer. */
    public static final String SEARCH = "search.phrase";
    /** « Mon projet » : une première phrase, puis la suite. */
    public static final String GOAL = "goal.text";

    /** « Mon histoire », en plusieurs paragraphes. */
    public static final String STORY = "story.text";
    /** « Ce à quoi je tiens » : quatre mots, chacun avec sa phrase. */
    public static final String VALUES = "values.";

    /** « Ma recherche », dans À propos : une valeur et un détail pour chacun. Une ligne laissée vide ne paraît pas. */
    public static final String INTERNSHIP = "search.internship";
    public static final String APPRENTICESHIP = "search.apprenticeship";
    public static final String SECTORS = "search.sectors";
    public static final String VALUE = ".value";
    public static final String DETAIL = ".detail";

    public static final String TITLE = "top.title";
    public static final String PHRASE = "top.phrase";
    public static final String GOOGLE_TITLE = "google.title";
    public static final String GOOGLE_DESCRIPTION = "google.description";

    private final String title;
    private final List<String> fields;

    /** @param own les champs que les autres pages n'ont pas */
    EditablePage(String title, String... own) {
        this.title = title;
        var all = new ArrayList<>(List.of(TITLE, PHRASE));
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

    /** Un champ de « Ma recherche » peut rester vide. */
    static boolean isOptional(String field) {
        return Stream.of(INTERNSHIP, APPRENTICESHIP, SECTORS).anyMatch(field::startsWith);
    }
}

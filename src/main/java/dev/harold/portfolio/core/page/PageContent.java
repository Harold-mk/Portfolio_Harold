package dev.harold.portfolio.core.page;

import dev.harold.portfolio.core.Text;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Les textes d'une page.
 *
 * @param texts       un texte par champ, par exemple « top.title »
 * @param searchShown la recherche en cours s'affiche sur l'accueil
 */
public record PageContent(Map<String, Text> texts, Boolean searchShown) {

    static final PageContent EMPTY = new PageContent(Map.of(), true);

    public PageContent {
        texts = texts == null ? Map.of() : texts;
        searchShown = searchShown == null || searchShown;
    }

    public Text text(String field) {
        Text text = texts.get(field);
        return text == null ? Text.EMPTY : text;
    }

    /** Les champs de cette page, tous présents, et aucun autre. */
    PageContent of(EditablePage page) {
        var known = new LinkedHashMap<String, Text>();
        page.fields().forEach(field -> known.put(field, text(field)));
        return new PageContent(known, page != EditablePage.HOME || searchShown);
    }
}

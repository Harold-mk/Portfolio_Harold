package dev.harold.portfolio.core.page;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.MissingText;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Les textes d'une page : son brouillon et sa copie en ligne (R-19).
 *
 * @param published ce que montre le site, ou rien
 * @param version   augmente à chaque enregistrement, zéro si la page n'a jamais été écrite
 */
public record Page(EditablePage id, PageContent draft, PageContent published, int version, Instant changedAt) {

    /** Ce qu'il reste à faire, du plus urgent au plus simple. */
    public enum Status { TO_WRITE, TO_TRANSLATE, CHANGED, ONLINE }

    public Status status() {
        List<MissingText> missing = missing();
        if (missing.stream().anyMatch(text -> text.language() == Language.FRENCH)) {
            return Status.TO_WRITE;
        }
        if (!missing.isEmpty()) {
            return Status.TO_TRANSLATE;
        }
        return draft.equals(published) ? Status.ONLINE : Status.CHANGED;
    }

    /** Les textes vides ou non traduits, dans l'ordre de l'écran. Une recherche masquée peut rester vide. */
    public List<MissingText> missing() {
        var missing = new ArrayList<MissingText>();
        for (String field : id.fields()) {
            if (EditablePage.isOptional(field)) {
                MissingText.checkOptional(missing, field, draft.text(field));
            } else if (!field.equals(EditablePage.SEARCH) || draft.searchShown()) {
                MissingText.check(missing, field, draft.text(field));
            }
        }
        return missing;
    }
}

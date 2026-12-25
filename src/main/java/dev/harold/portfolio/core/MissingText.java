package dev.harold.portfolio.core;

import java.util.List;

/**
 * Ce qui empêche une mise en ligne (R-06, V-11).
 *
 * @param field    le champ, par exemple « steps.0.title »
 * @param language la langue qui manque
 */
public record MissingText(String field, Language language) {

    /** Un texte obligatoire : le français d'abord, puis sa traduction. */
    public static void check(List<MissingText> missing, String field, Text text) {
        if (text.fr().isBlank()) {
            missing.add(new MissingText(field, Language.FRENCH));
        } else if (text.en().isBlank()) {
            missing.add(new MissingText(field, Language.ENGLISH));
        }
    }

    /** Un texte facultatif : s'il existe dans une langue, il existe dans les deux. */
    public static void checkOptional(List<MissingText> missing, String field, Text text) {
        if (!text.isEmpty()) {
            check(missing, field, text);
        }
    }
}

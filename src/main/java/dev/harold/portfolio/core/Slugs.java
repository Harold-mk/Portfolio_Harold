package dev.harold.portfolio.core;

import java.text.Normalizer;
import java.util.Locale;
import java.util.function.Predicate;

/** La fin d'une adresse, faite avec un titre : « Assistant documentaire » donne « assistant-documentaire ». */
public final class Slugs {

    private static final int LONGEST = 80;

    private Slugs() {
    }

    public static String of(String title, String fallback) {
        String plain = Normalizer.normalize(title.toLowerCase(Locale.ROOT).replace("œ", "oe").replace("æ", "ae"), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replaceAll("[^a-z0-9]+", "-");
        if (plain.length() > LONGEST) {
            int lastWord = plain.lastIndexOf('-', LONGEST);
            plain = plain.substring(0, lastWord > 0 ? lastWord : LONGEST);
        }
        plain = plain.replaceAll("^-|-$", "");
        return plain.isEmpty() ? fallback : plain;
    }

    /** Deux titres identiques donnent deux adresses différentes. */
    public static String free(String slug, Predicate<String> taken) {
        String free = slug;
        for (int i = 2; taken.test(free); i++) {
            free = slug + "-" + i;
        }
        return free;
    }
}

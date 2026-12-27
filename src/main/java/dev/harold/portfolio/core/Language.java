package dev.harold.portfolio.core;

import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Locale.LanguageRange;
import java.util.Optional;

/** Les deux langues du site. */
public enum Language {

    FRENCH("fr"),
    ENGLISH("en");

    private final String code;

    Language(String code) {
        this.code = code;
    }

    public String code() {
        return code;
    }

    public Locale locale() {
        return Locale.of(code);
    }

    public Language other() {
        return this == FRENCH ? ENGLISH : FRENCH;
    }

    public static Optional<Language> fromCode(String code) {
        return Arrays.stream(values()).filter(language -> language.code.equals(code)).findFirst();
    }

    /** V-01 : le début de l'adresse décide. Ailleurs, c'est le navigateur (R-01). */
    public static Language of(String path, String acceptLanguage) {
        String[] segments = path == null ? new String[0] : path.split("/");
        return fromCode(segments.length > 1 ? segments[1] : "").orElseGet(() -> preferredBy(acceptLanguage));
    }

    /**
     * R-01 : choisit la langue d'après celles du navigateur, dans leur ordre de préférence.
     * Sans français ni anglais dans la liste, le visiteur reçoit la version anglaise.
     */
    public static Language preferredBy(String acceptLanguage) {
        return parse(acceptLanguage).stream()
                .filter(range -> range.getWeight() > 0)
                .sorted(Comparator.comparingDouble(LanguageRange::getWeight).reversed())
                .map(range -> fromCode(Locale.forLanguageTag(range.getRange()).getLanguage()))
                .flatMap(Optional::stream)
                .findFirst()
                .orElse(ENGLISH);
    }

    private static List<LanguageRange> parse(String acceptLanguage) {
        if (acceptLanguage == null || acceptLanguage.isBlank()) {
            return List.of();
        }
        try {
            return LanguageRange.parse(acceptLanguage);
        } catch (IllegalArgumentException unreadable) {
            // Un en-tête mal écrit ne doit pas empêcher la page de s'afficher.
            return List.of();
        }
    }
}

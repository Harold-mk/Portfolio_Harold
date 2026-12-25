package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;

/** Un mois, écrit dans la langue de la page. */
final class Months {

    private Months() {
    }

    /** « octobre 2026 » ou « October 2026 » */
    static String withYear(YearMonth month, Language language) {
        return write(month, "LLLL uuuu", language);
    }

    /** « octobre » ou « October » */
    static String alone(YearMonth month, Language language) {
        return write(month, "LLLL", language);
    }

    static String capitalized(String text, Language language) {
        return text.isEmpty() ? text : text.substring(0, 1).toUpperCase(language.locale()) + text.substring(1);
    }

    private static String write(YearMonth month, String pattern, Language language) {
        return DateTimeFormatter.ofPattern(pattern, language.locale()).format(month);
    }
}

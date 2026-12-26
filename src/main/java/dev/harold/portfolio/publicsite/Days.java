package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import java.time.LocalDate;
import java.time.YearMonth;

/** Un jour, écrit dans la langue de la page. */
final class Days {

    private Days() {
    }

    /** « 1er décembre » ou « December 1 » */
    static String alone(LocalDate day, Language language) {
        String month = Months.alone(YearMonth.from(day), language);
        int number = day.getDayOfMonth();
        return language == Language.ENGLISH ? month + "\u00a0" + number : (number == 1 ? "1er" : String.valueOf(number)) + "\u00a0" + month;
    }

    /** « 1er décembre 2026 » ou « December 1, 2026 » */
    static String withYear(LocalDate day, Language language) {
        return alone(day, language) + (language == Language.ENGLISH ? ", " : " ") + day.getYear();
    }
}

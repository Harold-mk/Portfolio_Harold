package dev.harold.portfolio.core.profile;

import dev.harold.portfolio.core.Text;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.UUID;

/**
 * Une expérience ou une formation.
 *
 * @param title        l'intitulé, ou le diplôme
 * @param description  la mission et son résultat, ou la spécialité
 * @param organisation l'entreprise, l'organisateur ou l'établissement
 * @param city         facultative
 * @param start        « 2026-05 »
 * @param end          rien si c'est en cours. Un hackathon n'a qu'un mois
 * @param online       faux pour un brouillon
 */
public record Milestone(UUID id, Kind kind, Text title, Text description, String organisation, String city, String start, String end, boolean online) {

    public enum Kind { INTERNSHIP, HACKATHON, EDUCATION }

    public Milestone {
        kind = kind == null ? Kind.INTERNSHIP : kind;
        title = strip(title);
        description = strip(description);
        organisation = strip(organisation);
        city = strip(city);
        start = month(start);
        end = kind == Kind.HACKATHON ? "" : month(end);
    }

    Milestone withId(UUID newId) {
        return new Milestone(newId, kind, title, description, organisation, city, start, end, online);
    }

    Milestone withOnline(boolean isOnline) {
        return new Milestone(id, kind, title, description, organisation, city, start, end, isOnline);
    }

    private static Text strip(Text text) {
        return text == null ? Text.EMPTY : new Text(text.fr().strip(), text.en().strip());
    }

    private static String strip(String text) {
        return text == null ? "" : text.strip();
    }

    /** Un mois illisible est un mois absent. */
    private static String month(String text) {
        try {
            return YearMonth.parse(strip(text)).toString();
        } catch (DateTimeParseException unreadable) {
            return "";
        }
    }
}

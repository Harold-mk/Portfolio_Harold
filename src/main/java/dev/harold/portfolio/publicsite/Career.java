package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.profile.Milestone;
import dev.harold.portfolio.core.profile.Milestone.Kind;
import dev.harold.portfolio.core.profile.Milestones;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Component;

/** Le parcours de Harold, du présent vers le passé, avec ses dates en toutes lettres. */
@Component
class Career {

    /**
     * Une expérience ou une formation.
     *
     * @param when     ses dates, par exemple « Mai à août 2026 »
     * @param place    l'organisme et la ville, ou rien
     * @param lasting  elle dure : le fil s'épaissit. Un hackathon est un point
     * @param ongoing  elle continue aujourd'hui
     * @param duration « 4 mois », ou rien
     */
    public record Stage(String when, String title, String place, String text, boolean lasting, boolean ongoing, String duration) {
    }

    private final Milestones milestones;
    private final MessageSource texts;

    Career(Milestones milestones, MessageSource texts) {
        this.milestones = milestones;
        this.texts = texts;
    }

    List<Stage> experiences(Language language) {
        return online(milestone -> milestone.kind() != Kind.EDUCATION).map(milestone -> {
            YearMonth start = YearMonth.parse(milestone.start());
            YearMonth end = milestone.end().isEmpty() ? null : YearMonth.parse(milestone.end());
            boolean isLasting = milestone.kind() != Kind.HACKATHON;
            return new Stage(Months.capitalized(period(start, end, isLasting, language), language), in(milestone.title(), language), place(milestone),
                    in(milestone.description(), language), isLasting, isLasting && end == null, end == null || !isLasting ? "" : duration(start, end, language));
        }).toList();
    }

    /** La formation en cours porte le nom de l'école, les précédentes celui du diplôme. */
    List<Stage> education(Language language) {
        return online(milestone -> milestone.kind() == Kind.EDUCATION).map(milestone -> {
            String diploma = in(milestone.title(), language);
            boolean isOngoing = milestone.end().isEmpty();
            String details = isOngoing ? join(". ", join(", ", diploma, milestone.city()), in(milestone.description(), language))
                    : join(". ", place(milestone), in(milestone.description(), language));
            return new Stage(isOngoing ? message("career.ongoing", language) : years(milestone, language), isOngoing ? milestone.organisation() : diploma, "", details,
                    true, isOngoing, "");
        }).toList();
    }

    private Stream<Milestone> online(Predicate<Milestone> kind) {
        return milestones.online().stream().filter(kind);
    }

    /** « mai à août 2026 », « depuis mai 2026 » ou « mars 2026 » */
    private String period(YearMonth start, YearMonth end, boolean isLasting, Language language) {
        String from = Months.withYear(start, language);
        if (!isLasting || start.equals(end)) {
            return from;
        }
        if (end == null) {
            return message("career.since", language, from);
        }
        return message("career.from-to", language, start.getYear() == end.getYear() ? Months.alone(start, language) : from, Months.withYear(end, language));
    }

    private String years(Milestone milestone, Language language) {
        String start = milestone.start().substring(0, 4);
        String end = milestone.end().substring(0, 4);
        return start.equals(end) ? start : message("career.from-to", language, start, end);
    }

    /** Le premier et le dernier mois comptent : de mai à août, quatre mois. */
    private String duration(YearMonth start, YearMonth end, Language language) {
        long months = ChronoUnit.MONTHS.between(start, end) + 1;
        return message(months == 1 ? "career.one-month" : "career.months", language, months);
    }

    private static String place(Milestone milestone) {
        return join(", ", milestone.organisation(), milestone.city());
    }

    private static String in(Text text, Language language) {
        return Words.of(text, language).text();
    }

    private static String join(String link, String... parts) {
        return Stream.of(parts).filter(part -> !part.isBlank()).collect(Collectors.joining(link)).replace("..", ".");
    }

    private String message(String key, Language language, Object... values) {
        return texts.getMessage(key, values, language.locale());
    }
}

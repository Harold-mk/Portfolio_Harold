package dev.harold.portfolio.core.project;

import com.fasterxml.jackson.annotation.JsonIgnore;
import dev.harold.portfolio.core.Links;
import dev.harold.portfolio.core.Text;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * Tout ce que Harold écrit dans la fiche d'un projet. Un champ absent devient un champ vide.
 *
 * @param month        le mois du projet, par exemple « 2026-10 »
 * @param part         la part de Harold dans un travail d'équipe
 * @param technologies séparées par des virgules, les mêmes dans les deux langues
 * @param image        image principale. Sa description vient de Médias
 */
public record ProjectContent(Text title, Text phrase, List<UUID> categories, String month, Text duration, Text role, Text part,
                             String technologies, String demo, String code, UUID image, Text problem, List<Step> steps, Text solution,
                             List<Measure> measures, List<View> views) {

    /** Une étape de la méthode, avec une formule facultative. */
    public record Step(Text title, Text text, String formula) {

        public Step {
            title = orEmpty(title);
            text = orEmpty(text);
            formula = orEmpty(formula);
        }
    }

    /** Un chiffre mesuré, et ce qu'il mesure. */
    public record Measure(Text value, Text label) {

        public Measure {
            value = orEmpty(value);
            label = orEmpty(label);
        }
    }

    /** Une image de la fiche. */
    public record View(UUID image, Text caption, Text description) {

        public View {
            caption = orEmpty(caption);
            description = orEmpty(description);
        }
    }

    public ProjectContent {
        title = orEmpty(title);
        phrase = orEmpty(phrase);
        categories = orEmpty(categories).stream().distinct().toList();
        month = orEmpty(month);
        duration = orEmpty(duration);
        role = orEmpty(role);
        part = orEmpty(part);
        technologies = orEmpty(technologies);
        demo = orEmpty(demo);
        code = orEmpty(code);
        problem = orEmpty(problem);
        steps = orEmpty(steps);
        solution = orEmpty(solution);
        measures = orEmpty(measures);
        views = orEmpty(views).stream().filter(view -> view.image() != null).toList();
    }

    ProjectContent withCategories(List<UUID> kept) {
        return new ProjectContent(title, phrase, kept, month, duration, role, part, technologies, demo, code, image, problem, steps, solution,
                measures, views);
    }

    @JsonIgnore
    public Optional<YearMonth> yearMonth() {
        try {
            return Optional.of(YearMonth.parse(month));
        } catch (DateTimeParseException unreadable) {
            return Optional.empty();
        }
    }

    /** Les images montrées par la fiche. */
    public Stream<UUID> images() {
        return Stream.concat(Stream.ofNullable(image), views.stream().map(View::image));
    }

    /** « https:// » seul est un champ que Harold n'a pas rempli. */
    static boolean isWritten(String link) {
        return !link.isBlank() && !link.strip().equals("https://");
    }

    public Optional<String> demoLink() {
        return Optional.of(demo.strip()).filter(ProjectContent::isWritten).filter(Links::isSafe);
    }

    public Optional<String> codeLink() {
        return Optional.of(code.strip()).filter(ProjectContent::isWritten).filter(Links::isSafe);
    }

    private static Text orEmpty(Text text) {
        return text == null ? Text.EMPTY : text;
    }

    private static String orEmpty(String text) {
        return text == null ? "" : text;
    }

    private static <T> List<T> orEmpty(List<T> list) {
        return list == null ? List.of() : list.stream().filter(Objects::nonNull).toList();
    }
}

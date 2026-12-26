package dev.harold.portfolio.core.article;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * Un élément d'un article. Le site connaît chaque sorte et la dessine lui-même. Les champs « html » portent les seules mises en forme de
 * {@link RichText} ; tous les autres sont du texte.
 */
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "kind")
@JsonSubTypes({
        @JsonSubTypes.Type(value = Block.Paragraph.class, name = "PARAGRAPH"),
        @JsonSubTypes.Type(value = Block.Heading.class, name = "HEADING"),
        @JsonSubTypes.Type(value = Block.Subheading.class, name = "SUBHEADING"),
        @JsonSubTypes.Type(value = Block.Items.class, name = "LIST"),
        @JsonSubTypes.Type(value = Block.Quote.class, name = "QUOTE"),
        @JsonSubTypes.Type(value = Block.Pictures.class, name = "PICTURES"),
        @JsonSubTypes.Type(value = Block.Formula.class, name = "FORMULA"),
        @JsonSubTypes.Type(value = Block.Chart.class, name = "CHART"),
        @JsonSubTypes.Type(value = Block.Table.class, name = "TABLE"),
        @JsonSubTypes.Type(value = Block.Code.class, name = "CODE"),
        @JsonSubTypes.Type(value = Block.Takeaways.class, name = "TAKEAWAYS")})
public sealed interface Block {

    /** Une courbe de plus rendrait le graphique illisible (D-9). */
    int MOST_CURVES = 3;
    /** Aucun terme, ou aucune courbe, n'est en bleu. */
    int NO_KEY = -1;

    /** Le même élément, sans rien d'interdit. */
    default Block cleaned() {
        return this;
    }

    /** Ce qu'on lit, pour le temps de lecture (R-07). */
    default Stream<String> read() {
        return Stream.empty();
    }

    /** Il ne montrerait rien. */
    boolean isEmpty();

    record Paragraph(String html) implements Block {

        public Paragraph {
            html = orEmpty(html);
        }

        @Override
        public Block cleaned() {
            return new Paragraph(RichText.clean(html));
        }

        @Override
        public Stream<String> read() {
            return Stream.of(words(html));
        }

        @Override
        public boolean isEmpty() {
            return RichText.read(html).stream().allMatch(piece -> piece instanceof Inline.Text text && text.text().isBlank());
        }
    }

    /** Il entre dans le sommaire. */
    record Heading(String text) implements Block {

        public Heading {
            text = orEmpty(text);
        }

        @Override
        public Stream<String> read() {
            return Stream.of(text);
        }

        @Override
        public boolean isEmpty() {
            return text.isBlank();
        }
    }

    record Subheading(String text) implements Block {

        public Subheading {
            text = orEmpty(text);
        }

        @Override
        public Stream<String> read() {
            return Stream.of(text);
        }

        @Override
        public boolean isEmpty() {
            return text.isBlank();
        }
    }

    /** @param numbered des numéros, ou des tirets */
    record Items(Boolean numbered, List<String> items) implements Block {

        public Items {
            numbered = Boolean.TRUE.equals(numbered);
            items = orEmpty(items);
        }

        @Override
        public Block cleaned() {
            return new Items(numbered, cleanedLines(items));
        }

        @Override
        public Stream<String> read() {
            return items.stream().map(Block::words);
        }

        @Override
        public boolean isEmpty() {
            return cleanedLines(items).isEmpty();
        }
    }

    /** @param author facultatif */
    record Quote(String html, String author) implements Block {

        public Quote {
            html = orEmpty(html);
            author = orEmpty(author);
        }

        @Override
        public Block cleaned() {
            return new Quote(RichText.cleanWithoutDefinitions(html), author.strip());
        }

        @Override
        public Stream<String> read() {
            return Stream.of(words(html));
        }

        @Override
        public boolean isEmpty() {
            return RichText.cleanWithoutDefinitions(html).isBlank();
        }
    }

    /** Une image large, ou trois à comparer. */
    record Pictures(List<Picture> pictures, String caption) implements Block {

        public static final int COMPARED = 3;

        /**
         * @param image une image de Médias, ou rien tant qu'elle n'est pas choisie
         * @param name  écrit sous elle, quand trois images se comparent
         * @param value une valeur courte, sous le nom
         */
        public record Picture(UUID image, String name, String value) {

            public Picture {
                name = orEmpty(name);
                value = orEmpty(value);
            }
        }

        public Pictures {
            List<Picture> given = pictures == null ? List.of() : pictures.stream().filter(Objects::nonNull).toList();
            pictures = given.size() < COMPARED ? given.stream().limit(1).toList() : given.subList(0, COMPARED);
            caption = orEmpty(caption);
        }

        @Override
        public boolean isEmpty() {
            return pictures.stream().allMatch(picture -> picture.image() == null);
        }
    }

    /**
     * Une formule sur sa ligne, coupée en termes. Chacun peut porter quelques mots écrits à la main.
     *
     * @param key    le rang du terme en bleu, ou -1
     * @param spoken la formule en toutes lettres, lue par un lecteur d'écran
     */
    record Formula(String latex, List<Term> terms, Integer key, String spoken) implements Block {

        /** @param operator un signe entre deux termes : il n'a jamais de mots */
        public record Term(String mathml, String label, Boolean operator) {

            public Term {
                mathml = orEmpty(mathml);
                operator = Boolean.TRUE.equals(operator);
                label = operator ? "" : orEmpty(label);
            }
        }

        public Formula {
            key = key == null ? NO_KEY : key;
            latex = orEmpty(latex);
            terms = terms == null ? List.of() : terms.stream().filter(Objects::nonNull).toList();
            spoken = orEmpty(spoken);
        }

        @Override
        public Block cleaned() {
            return new Formula(latex.strip(), terms.stream().map(term -> new Term(RichText.cleanFormula(term.mathml()), term.label().strip(), term.operator())).toList(),
                    key, spoken.strip());
        }

        @Override
        public boolean isEmpty() {
            return terms.stream().allMatch(term -> term.mathml().isEmpty());
        }
    }

    /**
     * Des courbes, tracées à partir de leurs valeurs.
     *
     * @param axis    le nom des repères, par exemple « étape »
     * @param marks   les repères, de gauche à droite
     * @param key     le rang de la courbe en bleu, ou -1
     * @param spoken  ce que montre le graphique, lu par un lecteur d'écran
     */
    record Chart(String title, String axis, List<String> marks, List<Curve> curves, Integer key, String caption, String spoken) implements Block {

        /** @param values une par repère. Une valeur absente coupe la courbe */
        public record Curve(String name, List<Double> values) {

            public Curve {
                name = orEmpty(name);
                values = values == null ? List.of() : java.util.Collections.unmodifiableList(new java.util.ArrayList<>(values));
            }
        }

        public Chart {
            key = key == null ? NO_KEY : key;
            title = orEmpty(title);
            axis = orEmpty(axis);
            marks = marks == null ? List.of() : marks.stream().map(Block::orEmpty).toList();
            curves = curves == null ? List.of() : curves.stream().filter(Objects::nonNull).limit(MOST_CURVES).toList();
            caption = orEmpty(caption);
            spoken = orEmpty(spoken);
        }

        @Override
        public boolean isEmpty() {
            return marks.size() < 2 || curves.stream().flatMap(curve -> curve.values().stream()).noneMatch(Objects::nonNull);
        }
    }

    /** @param rows la première ligne porte les titres des colonnes */
    record Table(List<List<String>> rows, String caption) implements Block {

        public Table {
            rows = rows == null ? List.of() : rows.stream().filter(Objects::nonNull).map(row -> row.stream().map(Block::orEmpty).toList()).toList();
            caption = orEmpty(caption);
        }

        @Override
        public boolean isEmpty() {
            return rows.stream().flatMap(List::stream).allMatch(String::isBlank);
        }
    }

    /** @param language son nom écrit au-dessus, ou rien */
    record Code(String language, String text) implements Block {

        public Code {
            language = orEmpty(language);
            text = orEmpty(text);
        }

        @Override
        public boolean isEmpty() {
            return text.isBlank();
        }
    }

    /** « Ce qu'il faut retenir ». Un article n'en a qu'un, à la fin. */
    record Takeaways(List<String> items) implements Block {

        public Takeaways {
            items = orEmpty(items);
        }

        @Override
        public Block cleaned() {
            return new Takeaways(cleanedLines(items));
        }

        @Override
        public Stream<String> read() {
            return items.stream().map(Block::words);
        }

        @Override
        public boolean isEmpty() {
            return cleanedLines(items).isEmpty();
        }
    }

    private static List<String> cleanedLines(List<String> lines) {
        return lines.stream().map(RichText::cleanWithoutDefinitions).filter(line -> !line.isBlank()).toList();
    }

    private static String words(String html) {
        return RichText.plain(RichText.read(html));
    }

    private static String orEmpty(String text) {
        return text == null ? "" : text;
    }

    private static List<String> orEmpty(List<String> list) {
        return list == null ? List.of() : list.stream().filter(Objects::nonNull).toList();
    }
}

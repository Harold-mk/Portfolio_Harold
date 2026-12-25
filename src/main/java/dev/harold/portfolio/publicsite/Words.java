package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.Text;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Un texte dans la langue de la page.
 *
 * @param borrowed la traduction manque : l'aperçu montre le français, souligné. En ligne, cela n'arrive jamais (R-06)
 */
public record Words(String text, boolean borrowed) {

    static final Words NONE = new Words("", false);

    /**
     * Un morceau de phrase, avec ou sans coup de marqueur.
     *
     * @param sign la ponctuation qui suit des mots marqués : elle ne passe jamais seule à la ligne suivante
     */
    public record Piece(String text, boolean marked, String sign) {
    }

    /** Un paragraphe. Tout y est du texte : aucune balise n'est acceptée (SEC-07). */
    public record Paragraph(List<Piece> pieces, boolean borrowed) {
    }

    private static final Pattern MARKED = Pattern.compile("\\[\\[(.+?)]]([\\u00a0]?[.,;:!?…»)]+)?");
    private static final Pattern NEXT_SENTENCE = Pattern.compile("(?<=[.!?…])\\s+(?=[\\p{Lu}\\[])");

    static Words of(Text text, Language language) {
        if (language == Language.ENGLISH && !text.en().isBlank()) {
            return new Words(Typography.english(text.en().strip()), false);
        }
        return new Words(Typography.french(text.fr().strip()), language == Language.ENGLISH && !text.fr().isBlank());
    }

    public boolean isEmpty() {
        return text.isEmpty();
    }

    /** Un texte d'un seul paragraphe. */
    public Paragraph line() {
        return new Paragraph(pieces(text), borrowed);
    }

    /** La première phrase, puis le reste s'il y en a un. */
    public List<Paragraph> sentences() {
        return Arrays.stream(NEXT_SENTENCE.split(text, 2)).filter(sentence -> !sentence.isEmpty()).map(sentence -> new Paragraph(pieces(sentence), borrowed)).toList();
    }

    /** Une ligne vide sépare deux paragraphes. [[Deux crochets]] portent le marqueur. */
    List<Paragraph> paragraphs() {
        return Arrays.stream(text.split("\\R\\s*\\R")).map(String::strip).filter(paragraph -> !paragraph.isEmpty())
                .map(paragraph -> new Paragraph(pieces(paragraph), borrowed)).toList();
    }

    private static List<Piece> pieces(String paragraph) {
        var pieces = new ArrayList<Piece>();
        Matcher marked = MARKED.matcher(paragraph);
        int from = 0;
        while (marked.find()) {
            if (marked.start() > from) {
                pieces.add(new Piece(paragraph.substring(from, marked.start()), false, ""));
            }
            pieces.add(new Piece(marked.group(1), true, marked.group(2) == null ? "" : marked.group(2)));
            from = marked.end();
        }
        if (from < paragraph.length()) {
            pieces.add(new Piece(paragraph.substring(from), false, ""));
        }
        return pieces;
    }
}

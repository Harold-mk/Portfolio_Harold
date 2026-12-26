package dev.harold.portfolio.publicsite;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.article.RichText;
import dev.harold.portfolio.publicsite.ArticlePage.Note;
import dev.harold.portfolio.publicsite.ArticlePage.Piece;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class RichWordsTests {

    private static List<Piece> pieces(String html) {
        return RichWords.of(RichText.read(html));
    }

    /** Les morceaux, écrits pour être lus : ce qui ne se coupe pas est entre crochets. */
    private static String written(List<Piece> pieces) {
        return String.join("", pieces.stream().map(piece -> switch (piece.kind()) {
            case "text" -> piece.text();
            case "formula" -> "[" + piece.before() + "x" + piece.after() + "]";
            case "mark" -> "[" + piece.before() + written(piece.inside()) + piece.after() + "]";
            default -> written(piece.inside());
        }).toList()).replace('\u00a0', '_').replace('\u202f', '_');
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "On retire la moyenne <math><mi>x</mi></math>, puis on divise. | On retire la moyenne [x,] puis on divise.",
        "Une valeur (<math><mi>x</mi></math>) : la voici | Une valeur [(x)_:] la voici",
        "Est-ce <mark>juste</mark> ? Oui | Est-ce [juste_?] Oui",
        "« <mark>juste</mark> » | [«_juste_»]",
        "<math><mi>x</mi></math> seul | [x] seul",
        "<strong>La <mark>même</mark>.</strong> | La [même.]"})
    @DisplayName("B-01 : la ponctuation ne quitte jamais la formule ou le mot marqué qui la précède")
    void punctuationStays(String html, String expected) {
        assertThat(written(pieces(html))).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "Un début. | «_Un début._»",
        "« Un début. » | «_Un début._»",
        "\"Un début.\" | «_Un début._»",
        "“Un début.” | «_Un début._»",
        "Un « mot » cité | «_Un «_mot_» cité_»"})
    @DisplayName("B-01 : une citation a ses guillemets, jamais deux fois")
    void quotesAreNeverDoubled(String html, String expected) {
        assertThat(written(RichWords.quoted(pieces(html)))).isEqualTo(expected);
    }

    @Test
    @DisplayName("B-01 : deux mots expliqués dans une phrase donnent deux définitions, dans l'ordre, même en gras")
    void definitionsAreFound() {
        String html = "Le <dfn data-word=\"coût\" data-note=\"toutes les erreurs, en un nombre\">coût</dfn> et le "
                + "<strong><dfn data-word=\"pas\" data-note=\"la taille d'un saut\">pas</dfn></strong>.";
        assertThat(RichWords.notes(RichText.read(html))).containsExactly(new Note("coût", "toutes les erreurs, en un nombre"), new Note("pas", "la taille d’un saut"));
    }
}

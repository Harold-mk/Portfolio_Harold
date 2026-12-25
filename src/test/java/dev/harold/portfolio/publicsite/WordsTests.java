package dev.harold.portfolio.publicsite;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.publicsite.Words.Paragraph;
import dev.harold.portfolio.publicsite.Words.Piece;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class WordsTests {

    @ParameterizedTest
    @DisplayName("Page d'un projet : les espaces du français restent collés à leur signe")
    @CsvSource(delimiter = '|', textBlock = """
            Pourquoi ?          | Pourquoi_?
            « oui » : non !     | «_oui_»_: non_!
            90 % de 4 000 pages | 90_% de 4_000 pages
            l'an 2026           | l’an 2026
            a ? b : c           | a_? b_: c
            """)
    void frenchTypography(String typed, String shown) {
        assertThat(Words.of(new Text(typed, ""), Language.FRENCH).text()).isEqualTo(shown.replace('_', '\u00a0'));
    }

    @Test
    @DisplayName("Page d'un projet : l'apostrophe anglaise est la bonne aussi")
    void englishTypography() {
        assertThat(Words.of(new Text("", "It doesn't fail."), Language.ENGLISH).text()).isEqualTo("It doesn’t fail.");
    }

    @Test
    @DisplayName("Page d'un projet : une ligne vide sépare deux paragraphes, et deux crochets portent le marqueur")
    void paragraphs() {
        assertThat(Words.of(new Text("Il fallait [[une source]].\n\n\nEnsuite", ""), Language.FRENCH).paragraphs()).containsExactly(
                new Paragraph(List.of(new Piece("Il fallait ", false, ""), new Piece("une source", true, ".")), false),
                new Paragraph(List.of(new Piece("Ensuite", false, "")), false));
        assertThat(Words.of(new Text(" \n ", ""), Language.FRENCH).paragraphs()).isEmpty();
        assertThat(Words.of(new Text("un [[ouvert et ]] vide [[]]", ""), Language.FRENCH).paragraphs()).hasSize(1);
    }

    @Test
    @DisplayName("Accueil : la ponctuation reste collée aux mots marqués, et la première phrase se sépare de la suite")
    void signsAndSentences() {
        assertThat(Words.of(new Text("Connais-tu [[ce mot]] ? Non, [[pas lui]] !", ""), Language.FRENCH).line().pieces()).containsExactly(
                new Piece("Connais-tu ", false, ""), new Piece("ce mot", true, "\u00a0?"), new Piece(" Non, ", false, ""), new Piece("pas lui", true, "\u00a0!"));
        List<Paragraph> two = Words.of(new Text("Une phrase [[finie]]. Puis une autre. Et une fin.", ""), Language.FRENCH).sentences();
        assertThat(two).hasSize(2);
        assertThat(two.getFirst().pieces().getLast()).isEqualTo(new Piece("finie", true, "."));
        assertThat(two.getLast().pieces()).containsExactly(new Piece("Puis une autre. Et une fin.", false, ""));
        assertThat(Words.of(new Text("Version 2.0 seule", ""), Language.FRENCH).sentences()).hasSize(1);
        assertThat(Words.NONE.sentences()).isEmpty();
    }

    @Test
    @DisplayName("Page d'un projet : seule une traduction absente est empruntée au français")
    void borrowedWords() {
        assertThat(Words.of(new Text("Bonjour", "Hello"), Language.ENGLISH)).isEqualTo(new Words("Hello", false));
        assertThat(Words.of(new Text("Bonjour", " "), Language.ENGLISH)).isEqualTo(new Words("Bonjour", true));
        assertThat(Words.of(Text.EMPTY, Language.ENGLISH)).isEqualTo(new Words("", false));
    }
}

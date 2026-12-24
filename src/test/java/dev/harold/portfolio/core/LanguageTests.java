package dev.harold.portfolio.core;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class LanguageTests {

    @ParameterizedTest(name = "{0} donne {1}")
    @DisplayName("R-01 : la langue du navigateur décide")
    @CsvSource(delimiter = '|', textBlock = """
            fr                          | FRENCH
            fr-FR,fr;q=0.9,en;q=0.8     | FRENCH
            fr-CA                       | FRENCH
            en-US,en;q=0.9,fr;q=0.8     | ENGLISH
            en;q=0.4,fr;q=0.9           | FRENCH
            de-DE,de;q=0.9,fr;q=0.5     | FRENCH
            """)
    void followsTheBrowser(String acceptLanguage, Language expected) {
        assertThat(Language.preferredBy(acceptLanguage)).isEqualTo(expected);
    }

    @ParameterizedTest(name = "« {0} » donne l''anglais")
    @DisplayName("R-01 : une autre langue, ou une valeur illisible, donne l'anglais")
    @NullAndEmptySource
    @ValueSource(strings = {"de-DE,de;q=0.9", "es", "*", "fr;q=0", "fr;q=abc", ";;;", "!"})
    void fallsBackToEnglish(String acceptLanguage) {
        assertThat(Language.preferredBy(acceptLanguage)).isEqualTo(Language.ENGLISH);
    }

    @Test
    @DisplayName("V-01 : chaque langue a son code, et mène à l'autre")
    void hasACodeAndAnOpposite() {
        assertThat(Language.fromCode("fr")).contains(Language.FRENCH);
        assertThat(Language.fromCode("en")).contains(Language.ENGLISH);
        assertThat(Language.fromCode("de")).isEmpty();
        assertThat(Language.FRENCH.other()).isEqualTo(Language.ENGLISH);
        assertThat(Language.ENGLISH.other()).isEqualTo(Language.FRENCH);
    }
}

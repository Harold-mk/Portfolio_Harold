package dev.harold.portfolio.publicsite;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class MessagesTests {

    @Test
    @DisplayName("Q-01 : chaque texte de l'interface existe en français et en anglais")
    void everyMessageExistsInBothLanguages() throws IOException {
        Properties french = read("/messages_fr.properties");
        Properties english = read("/messages.properties");

        assertThat(french.stringPropertyNames()).isNotEmpty()
                .containsExactlyInAnyOrderElementsOf(english.stringPropertyNames());
        assertThat(french.values()).noneMatch(text -> text.toString().isBlank());
        assertThat(english.values()).noneMatch(text -> text.toString().isBlank());
    }

    private static Properties read(String file) throws IOException {
        Properties messages = new Properties();
        try (var reader = new InputStreamReader(MessagesTests.class.getResourceAsStream(file), StandardCharsets.UTF_8)) {
            messages.load(reader);
        }
        return messages;
    }
}

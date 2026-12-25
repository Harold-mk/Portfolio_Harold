package dev.harold.portfolio.core.access;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class DeviceNamesTests {

    @ParameterizedTest(name = "{1}")
    @DisplayName("SEC-29 : l'appareil est noté en clair, sans recopier ce que le navigateur envoie")
    @CsvSource(delimiter = '|', textBlock = """
            Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0                                           | Firefox sous Windows
            Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0  | Edge sous Windows
            Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36                      | Chrome sous Linux
            Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36            | Chrome sous Android
            Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1        | Safari sous iPhone
            Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15      | Safari sous macOS
            <script>alert(1)</script>                                                                                                  | un navigateur inconnu sous un système inconnu
                                                                                                                                       | un navigateur inconnu sous un système inconnu
            """)
    void givesAShortName(String userAgent, String expected) {
        assertThat(DeviceNames.of(userAgent)).isEqualTo(expected);
    }
}

package dev.harold.portfolio.publicsite;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.message.ContactDesk;
import dev.harold.portfolio.core.visit.VisitArchive;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.LocalDate;
import java.time.Period;
import java.util.HexFormat;
import java.util.Properties;
import java.util.TreeMap;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

/** V-06 : ce que les pages légales promettent est ce que le site fait. */
class LegalTextsTests {

    private static final Properties FRENCH = load("messages_fr.properties");
    private static final Properties ENGLISH = load("messages.properties");

    /** L'empreinte des textes légaux du jour écrit dans LegalPage. */
    private static final LocalDate DAY = LocalDate.of(2026, 12, 28);
    private static final String FINGERPRINT = "52e2d02643e4c5b6";

    private static Properties load(String name) {
        var texts = new Properties();
        try (var file = new InputStreamReader(new ClassPathResource(name).getInputStream(), StandardCharsets.UTF_8)) {
            texts.load(file);
        } catch (IOException missing) {
            throw new IllegalStateException(missing);
        }
        return texts;
    }

    private static void promises(String key, String french, String english) {
        assertThat(FRENCH.getProperty(key)).contains(french);
        assertThat(ENGLISH.getProperty(key)).contains(english);
    }

    @Test
    @DisplayName("V-06 : les messages, le journal et les visites sont effacés après la durée annoncée")
    void months() {
        assertThat(ContactDesk.KEPT).isEqualTo(Period.ofMonths(12));
        promises("privacy.message.deleted", "Après 12 mois", "After 12 months");
        assertThat(Journal.KEPT).isEqualTo(Period.ofMonths(12));
        promises("privacy.attempt.deleted", "Après 12 mois", "After 12 months");
        assertThat(VisitArchive.KEPT).isEqualTo(Period.ofMonths(25));
        promises("privacy.visit.deleted", "Après 25 mois", "After 25 months");
    }

    @Test
    @DisplayName("V-06, SEC-11 : les empreintes contre les robots durent ce que dit la politique")
    void fingerprints() {
        assertThat(ContactDesk.CONNECTION_KEPT).isEqualTo(Duration.ofHours(1));
        promises("privacy.data.robots", "de votre connexion pendant une heure", "of your connection for one hour");
        assertThat(ContactDesk.ADDRESS_KEPT).isEqualTo(Duration.ofDays(1));
        promises("privacy.data.robots", "de votre adresse e-mail pendant un jour", "of your email address for one day");
    }

    @Test
    @DisplayName("Fiche 8 : un texte légal qui change demande une nouvelle date de mise à jour")
    void dateFollowsTheTexts() throws Exception {
        var texts = new TreeMap<String, String>();
        for (Properties language : new Properties[] {FRENCH, ENGLISH}) {
            language.stringPropertyNames().stream().filter(key -> key.startsWith("legal") || key.startsWith("privacy"))
                    .forEach(key -> texts.merge(key, language.getProperty(key), (french, english) -> french + "\n" + english));
        }
        String fingerprint = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(texts.toString().getBytes(StandardCharsets.UTF_8)), 0, 8);
        assertThat(fingerprint).as("Un texte légal a changé : changer aussi LegalPage.UPDATED, puis cette empreinte et ce jour").isEqualTo(FINGERPRINT);
        assertThat(LegalPage.UPDATED).isEqualTo(DAY);
    }
}

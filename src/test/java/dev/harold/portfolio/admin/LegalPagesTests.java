package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.SiteChanges.SiteChanged;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Les mentions légales et la politique de confidentialité, sur le site entier (L-01, L-02, V-06). Le nom et l'adresse sont inventés. */
class LegalPagesTests extends AdminTest {

    private static final List<String> PAGES = List.of("/fr/mentions-legales", "/en/legal-notice", "/fr/politique-de-confidentialite", "/en/privacy-policy");
    private static final String NAME = "DUPONT Camille";

    private void fill() {
        database.sql("insert into site_setting (name, value) values ('EMAIL', 'bonjour@example.com'), ('FULL_NAME', :name)").param("name", NAME).update();
        events.publishEvent(new SiteChanged());
    }

    private String read(String path) {
        var answer = visitor().get(path);
        assertThat(answer.status()).as(path).isEqualTo(200);
        return answer.body().replace('\u00a0', ' ');
    }

    /** Les mots que lit un visiteur, sans les balises. */
    private String words(String path) {
        return read(path).replaceAll("(?s)<head>.*?</head>", "").replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").replace(" .", ".");
    }

    @Test
    @DisplayName("L-01 : les mentions légales nomment l'éditeur, son adresse e-mail et l'hébergeur")
    void legalNotice() {
        fill();
        assertThat(words("/fr/mentions-legales")).contains("Ce site est publié par " + NAME + ", à titre personnel.", "Directeur de la publication : " + NAME + ".",
                "Pour me joindre : bonjour@example.com.", "OVH SAS, 2 rue Kellermann, 59100 Roubaix, France.", "article 1-1", "Mise à jour le ");
        assertThat(words("/en/legal-notice")).contains("published by " + NAME, "Publication director: " + NAME + ".", "To reach me: bonjour@example.com.", "OVH SAS");
        assertThat(read("/fr/mentions-legales")).contains("href=\"mailto:bonjour@example.com\"");
    }

    @Test
    @DisplayName("L-02, V-06 : la politique nomme le responsable, les prestataires, les droits et la CNIL")
    void privacyPolicy() {
        fill();
        assertThat(words("/fr/politique-de-confidentialite")).contains(NAME + ", qui publie ce site, est responsable de vos données.", "OVHcloud", "Resend", "Cloudflare", "Umami",
                "intérêt légitime", "consulter vos données", "Écrivez à bonjour@example.com et je vous réponds en un mois au plus.", "cnil.fr");
        assertThat(words("/en/privacy-policy")).contains(NAME + ", who publishes this site", "OVHcloud", "Resend", "Cloudflare", "Umami", "legitimate interest",
                "Write to bonjour@example.com and I’ll reply within one month at most.", "cnil.fr");
    }

    @Test
    @DisplayName("L-02 : la newsletter n'est pas citée avant d'exister")
    void nothingAboutTheNewsletter() {
        for (String path : PAGES) {
            assertThat(words(path).toLowerCase()).as(path).doesNotContain("newsletter", "abonne", "subscri");
        }
    }

    @Test
    @DisplayName("Fiche 8 : sans e-mail affiché, la page Contact le remplace, et la phrase reste juste")
    void withoutAnAddress() {
        events.publishEvent(new SiteChanged());
        assertThat(words("/fr/mentions-legales")).contains("Pour me joindre : la page Contact.");
        assertThat(words("/fr/politique-de-confidentialite")).contains("Écrivez-moi depuis la page Contact et je vous réponds en un mois au plus.");
        assertThat(words("/en/privacy-policy")).contains("Write to me from the Contact page and I’ll reply within one month at most.");
        assertThat(read("/en/privacy-policy")).contains("href=\"/en/contact\"").doesNotContain("mailto:");
    }

    @ParameterizedTest(name = "{0}")
    @DisplayName("L-01, L-02 : un lien y mène depuis chaque page du site, même la page introuvable")
    @ValueSource(strings = {"/fr", "/fr/a-propos", "/fr/realisations", "/fr/blog", "/fr/contact", "/fr/mentions-legales", "/fr/politique-de-confidentialite", "/fr/inconnue"})
    void linkedFromEveryPage(String path) {
        assertThat(visitor().get(path, "Accept", "text/html").body()).contains("href=\"/fr/mentions-legales\"", "href=\"/fr/politique-de-confidentialite\"");
    }

    @Test
    @DisplayName("L-01, L-02 : chaque ligne du sommaire mène à sa partie")
    void summary() {
        for (String path : PAGES) {
            String page = read(path);
            List<String> links = Pattern.compile("href=\"#([a-z.-]+)\"").matcher(page).results().map(found -> found.group(1)).filter(id -> !id.equals("contenu")).toList();
            assertThat(links).as(path).hasSize(5).doesNotHaveDuplicates().allSatisfy(id -> assertThat(page).contains("<h2 id=\"" + id + "\""));
        }
    }
}

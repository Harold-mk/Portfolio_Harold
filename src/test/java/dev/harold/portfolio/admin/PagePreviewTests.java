package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.media.TestFiles;
import dev.harold.portfolio.core.page.EditablePage;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** L'aperçu de l'accueil, d'À propos, de Réalisations, du blog et de Contact, avec les textes en cours (A-06). */
class PagePreviewTests extends AdminTest {

    private static final Pattern IMAGE = Pattern.compile("src=\"(/[a-z/]*images/[^\"]+)\"");

    private Browser harold;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
    }

    private Answer save(String page, Map<String, Object> texts) {
        int version = harold.get("/api/pages/" + page).json().path("version").asInt();
        return harold.post("/api/pages/" + page, "version", version, "content", Map.of("texts", texts, "searchShown", true));
    }

    private static Map<String, Object> texts(String page) {
        var texts = new LinkedHashMap<String, Object>();
        EditablePage.valueOf(page).fields().forEach(field -> texts.put(field, text("Texte de " + field, "Text of " + field)));
        texts.put("google.description", text("Description " + page, "Description of " + page));
        return texts;
    }

    @ParameterizedTest
    @CsvSource({"HOME, /fr, /en", "ABOUT, /fr/a-propos, /en/about", "WORK, /fr/realisations, /en/work", "BLOG, /fr/blog, /en/blog", "CONTACT, /fr/contact, /en/contact"})
    @DisplayName("A-06, R-19 : l'aperçu d'une page montre la dernière phrase écrite, le site garde l'ancienne")
    void lastSentence(String page, String french, String english) {
        Map<String, Object> texts = texts(page);
        Answer saved = save(page, texts);
        assertThat(harold.post("/api/pages/" + page + "/publish", "version", saved.json().path("version").asInt()).status()).isEqualTo(200);
        assertThat(visitor().get(french).body()).contains("Texte de top.phrase");

        texts.put("top.phrase", text("Une phrase toute neuve.", "A brand new sentence."));
        texts.put("top.title", text("Un titre à traduire", ""));
        assertThat(save(page, texts).status()).isEqualTo(200);
        assertThat(harold.get("/fr/apercu/pages/" + page).body()).contains("Une phrase toute neuve.", "Un titre à traduire</h1>", "<html lang=\"fr\"")
                .doesNotContain("Texte de top.phrase");
        // Une traduction absente reste en français, soulignée.
        assertThat(harold.get("/en/apercu/pages/" + page).body())
                .contains("A brand new sentence.", "<span class=\"absent\" lang=\"fr\">Un titre à traduire</span>", "<html lang=\"en\"");
        assertThat(visitor().get(french).body()).contains("Texte de top.phrase").doesNotContain("toute neuve");
        assertThat(visitor().get(english).body()).contains("Text of top.phrase").doesNotContain("brand new");
    }

    @ParameterizedTest
    @ValueSource(strings = {"HOME", "ABOUT", "WORK", "BLOG", "CONTACT"})
    @DisplayName("SEC-07, SEC-10, SEC-13 : l'aperçu d'une page suit les mêmes règles que celui d'un projet")
    void previewIsPrivate(String page) {
        Map<String, Object> texts = texts(page);
        texts.replaceAll((field, value) -> text("<script>alert(1)</script>", "<img src=x onerror=alert(1)>"));
        save(page, texts);
        Answer preview = harold.get("/fr/apercu/pages/" + page);
        assertThat(preview.status()).isEqualTo(200);
        assertThat(preview.body()).contains("&lt;script&gt;", "noindex").doesNotContain("<script>alert", "rel=\"alternate\"", "og:");
        assertThat(harold.get("/en/apercu/pages/" + page).body()).contains("&lt;img src=x").doesNotContain("<img src=x");
        assertThat(preview.header("Content-Security-Policy")).contains("frame-ancestors 'self'", "default-src 'none'", "script-src 'self'").doesNotContain("unsafe", "frame-src");
        assertThat(preview.header("X-Frame-Options")).isEqualTo("SAMEORIGIN");
        assertThat(preview.header("Cache-Control")).contains("no-store");
        assertThat(harold.get("/pages/accueil").header("Content-Security-Policy")).contains("frame-ancestors 'none'", "frame-src 'self'");

        assertThat(firefox().get("/fr/apercu/pages/" + page).status()).isEqualTo(404);
        assertThat(visitor().get("/fr/apercu/pages/" + page).status()).isEqualTo(404);
    }

    @Test
    @DisplayName("A-06 : l'aperçu d'une page jamais écrite s'ouvre, celui d'une page inconnue est introuvable")
    void otherPreviews() {
        for (String page : List.of("HOME", "ABOUT", "WORK", "BLOG", "CONTACT")) {
            assertThat(harold.get("/fr/apercu/pages/" + page).status()).as(page).isEqualTo(200);
        }
        for (String page : List.of("COMPONENTS", "home", "autre")) {
            assertThat(harold.get("/fr/apercu/pages/" + page).status()).as(page).isEqualTo(404);
        }
    }

    @Test
    @DisplayName("A-06 : le formulaire de l'aperçu ne mène nulle part")
    void previewedForm() {
        String body = harold.get("/fr/apercu/pages/CONTACT").body();
        assertThat(body).contains("data-form").doesNotContain("action=");
        assertThat(visitor().get("/fr/contact").body()).contains("action=\"/fr/contact\"");
    }

    @Test
    @DisplayName("A-06, SEC-13 : les images d'un aperçu viennent de l'administration, dans une page comme sous un projet")
    void imagesOfThePreview() throws Exception {
        String category = harold.get("/api/categories").json().get(0).path("id").asString();
        String image = harold.upload("/api/images", "essai.png", TestFiles.image("png", 800, 500)).json().path("id").asString();
        harold.post("/api/images/" + image + "/description", "french", "Deux couleurs.", "english", "Two colours.");
        Map<String, Object> content = ProjectForms.minimal("Avec image", "With image", "2026-02", category);
        content.put("image", image);
        String id = harold.post("/api/projects", "content", content).json().path("id").asString();
        assertThat(harold.post("/api/projects/" + id + "/publish", "version", 1).status()).isEqualTo(200);
        String draft = harold.post("/api/projects", "content", ProjectForms.minimal("Brouillon", "Draft", "2026-01", category)).json().path("id").asString();

        for (String path : List.of("/fr/apercu/pages/HOME", "/fr/apercu/pages/WORK", "/fr/apercu/projets/" + draft)) {
            Matcher found = IMAGE.matcher(harold.get(path).body());
            assertThat(found.find()).as(path).isTrue();
            assertThat(harold.get(found.group(1)).status()).as(path + " : " + found.group(1)).isEqualTo(200);
        }
    }
}

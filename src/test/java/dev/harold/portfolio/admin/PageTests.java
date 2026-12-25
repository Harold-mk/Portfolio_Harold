package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.page.EditablePage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class PageTests extends AdminTest {

    @Autowired
    private LoadTextsCommand command;

    @Autowired
    private JsonMapper json;

    @TempDir
    private Path folder;

    private Browser harold;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        database.sql("delete from journal").update();
    }

    /** Des textes inventés pour tous les champs, différents d'une page à l'autre. */
    private static Map<String, Object> texts(EditablePage page) {
        var texts = new LinkedHashMap<String, Object>();
        page.fields().forEach(field -> texts.put(field, text(page.title() + ", " + field, page.name() + ", " + field)));
        return texts;
    }

    private Answer save(EditablePage page, Map<String, Object> texts, boolean searchShown) {
        int version = harold.get("/api/pages/" + page).json().path("version").asInt();
        return harold.post("/api/pages/" + page, "version", version, "content", Map.of("texts", texts, "searchShown", searchShown));
    }

    private Answer publish(EditablePage page) {
        return harold.post("/api/pages/" + page + "/publish", "version", harold.get("/api/pages/" + page).json().path("version").asInt());
    }

    private void online(EditablePage page) {
        save(page, texts(page), true);
        Answer answer = publish(page);
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
    }

    private String status(EditablePage page) {
        return harold.get("/api/pages/" + page).json().path("status").asString();
    }

    private static String find(String page, String pattern) {
        Matcher matcher = Pattern.compile(pattern).matcher(page);
        return matcher.find() ? matcher.group(1) : null;
    }

    private String load(String file) throws IOException {
        Path path = Files.writeString(folder.resolve("textes.json"), file);
        var output = new ByteArrayOutputStream();
        command.run(path, new PrintStream(output, true, StandardCharsets.UTF_8));
        return output.toString(StandardCharsets.UTF_8);
    }

    @Test
    @DisplayName("R-19, Q-05 : une modification attend « Mettre à jour », puis change le titre et la description lus par Google")
    void changesWait() {
        assertThat(status(EditablePage.BLOG)).isEqualTo("TO_WRITE");
        online(EditablePage.BLOG);
        assertThat(visitor().get("/fr/blog").body()).contains("<title>Blog, google.title</title>", "content=\"Blog, google.description\"", "Blog, top.title</h1>");

        Map<String, Object> texts = texts(EditablePage.BLOG);
        texts.put("google.title", text("Un nouveau titre", "A new title"));
        assertThat(save(EditablePage.BLOG, texts, true).json().path("status").asString()).isEqualTo("CHANGED");
        assertThat(visitor().get("/fr/blog").body()).contains("<title>Blog, google.title</title>");

        assertThat(publish(EditablePage.BLOG).json().path("status").asString()).isEqualTo("ONLINE");
        assertThat(visitor().get("/fr/blog").body()).contains("<title>Un nouveau titre</title>");
        assertThat(visitor().get("/en/blog").body()).contains("<title>A new title</title>");
        assertThat(visitor().get("/en/blog").header("Cache-Control")).isEqualTo("no-cache");
        assertThat(journal()).containsExactly("CONTENT_PUBLISHED", "CONTENT_UPDATED");
    }

    @ParameterizedTest
    @EnumSource(EditablePage.class)
    @DisplayName("R-06 : chaque texte vide ou non traduit bloque la mise à jour, et son champ est nommé")
    void everyTextIsNeeded(EditablePage page) {
        for (String field : page.fields()) {
            Map<String, Object> texts = texts(page);
            texts.put(field, text("Un texte", " "));
            assertThat(save(page, texts, true).json().path("status").asString()).isEqualTo("TO_TRANSLATE");
            assertThat(missing(publish(page))).containsExactly(field + " ENGLISH");
            texts.put(field, text("", "A text"));
            assertThat(save(page, texts, true).json().path("status").asString()).isEqualTo("TO_WRITE");
            assertThat(missing(publish(page))).containsExactly(field + " FRENCH");
        }
        assertThat(journal()).isEmpty();
    }

    private static List<String> missing(Answer refusal) {
        assertThat(refusal.problem()).isEqualTo("INCOMPLETE");
        var fields = new ArrayList<String>();
        refusal.json().path("fields").forEach(field -> fields.add(field.path("field").asString() + " " + field.path("language").asString()));
        return fields;
    }

    @Test
    @DisplayName("A-03 : une recherche masquée peut rester vide")
    void hiddenSearchMayBeEmpty() {
        Map<String, Object> texts = texts(EditablePage.HOME);
        texts.put("search.phrase", text("", ""));
        save(EditablePage.HOME, texts, false);
        assertThat(publish(EditablePage.HOME).status()).isEqualTo(200);
        save(EditablePage.HOME, texts, true);
        assertThat(missing(publish(EditablePage.HOME))).containsExactly("search.phrase FRENCH");
    }

    @Test
    @DisplayName("A-03 : une ligne de « Ma recherche » peut rester vide, mais jamais à moitié traduite")
    void searchLinesAreOptional() {
        Map<String, Object> texts = texts(EditablePage.ABOUT);
        texts.keySet().stream().filter(field -> field.startsWith("search.")).toList().forEach(field -> texts.put(field, text("", "")));
        save(EditablePage.ABOUT, texts, true);
        assertThat(publish(EditablePage.ABOUT).status()).isEqualTo(200);
        texts.put("search.sectors.value", text("Tous les secteurs", ""));
        save(EditablePage.ABOUT, texts, true);
        assertThat(missing(publish(EditablePage.ABOUT))).containsExactly("search.sectors.value ENGLISH");
    }

    @Test
    @DisplayName("Q-05 : deux pages n'ont jamais la même description, et chacune cite ses deux adresses")
    void descriptionsAreUnique() {
        for (EditablePage page : EditablePage.values()) {
            online(page);
        }
        Map<String, Object> texts = texts(EditablePage.CONTACT);
        texts.put("google.description", text("Une autre", "BLOG, GOOGLE.DESCRIPTION "));
        save(EditablePage.CONTACT, texts, true);
        Answer refused = publish(EditablePage.CONTACT);
        assertThat(refused.problem()).isEqualTo("SAME_DESCRIPTION");
        assertThat(refused.json().path("uses").get(0).asString()).isEqualTo("Blog");

        var titles = new ArrayList<String>();
        var descriptions = new ArrayList<String>();
        for (String path : List.of("/fr", "/fr/a-propos", "/fr/realisations", "/fr/blog", "/fr/contact", "/en", "/en/about", "/en/work", "/en/blog", "/en/contact")) {
            String page = visitor().get(path).body();
            titles.add(find(page, "<title>([^<]+)</title>"));
            descriptions.add(find(page, "<meta name=\"description\" content=\"([^\"]+)\""));
            for (String language : List.of("fr", "en", "x-default")) {
                String address = find(page, "hreflang=\"" + language + "\" href=\"([^\"]+)\"");
                assertThat(visitor().get(java.net.URI.create(address).getPath()).status()).as(address).isEqualTo(200);
            }
        }
        assertThat(titles).doesNotContainNull().doesNotHaveDuplicates();
        assertThat(descriptions).doesNotContainNull().doesNotHaveDuplicates();
    }

    @Test
    @DisplayName("A-06 : un autre appareil n'est pas écrasé sans une question")
    void twoDevices() {
        online(EditablePage.WORK);
        int version = harold.get("/api/pages/WORK").json().path("version").asInt();
        save(EditablePage.WORK, texts(EditablePage.WORK), true);
        Object[] old = {"version", version, "content", Map.of("texts", texts(EditablePage.WORK))};
        assertThat(harold.post("/api/pages/WORK", old).problem()).isEqualTo("CHANGED_ELSEWHERE");
        assertThat(harold.post("/api/pages/WORK/publish", "version", version).status()).isEqualTo(409);
        assertThat(harold.post("/api/pages/WORK", "version", version, "content", Map.of("texts", texts(EditablePage.WORK)), "force", true).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("A-03 : une page ou un champ inconnu n'existe pas")
    void unknownFieldsAreForgotten() {
        Map<String, Object> texts = texts(EditablePage.BLOG);
        texts.put("inconnu", text("a", "b"));
        assertThat(save(EditablePage.BLOG, texts, true).json().path("content").path("texts").size()).isEqualTo(4);
        assertThat(harold.get("/api/pages/LEGAL").status()).isEqualTo(400);
        assertThat(harold.get("/pages/accueil").status()).isEqualTo(200);
        assertThat(firefox().get("/pages/accueil").header("Location")).endsWith("/connexion");
    }

    @Test
    @DisplayName("A-03 : le pied de page suit les nouvelles adresses, et une coordonnée vide en est absente")
    void footerFollowsTheContactDetails() {
        assertThat(visitor().get("/fr").body()).doesNotContain("mailto:", ">GitHub<", ">LinkedIn<");
        harold.post("/api/contact", "email", " bonjour@example.com ", "linkedin", "https://www.linkedin.com/in/exemple", "github", "https://github.com/exemple");
        assertThat(visitor().get("/fr").body()).contains("href=\"mailto:bonjour@example.com\"", "href=\"https://www.linkedin.com/in/exemple\"", "href=\"https://github.com/exemple\"");

        harold.post("/api/contact", "github", "https://github.com/autre");
        assertThat(visitor().get("/en/work").body()).contains("https://github.com/autre", "bonjour@example.com");
        harold.post("/api/contact", "email", "");
        assertThat(visitor().get("/fr").body()).doesNotContain("mailto:");
        assertThat(journal()).hasSize(5).containsOnly("SETTINGS_CHANGED");
    }

    @ParameterizedTest
    @ValueSource(strings = {"javascript:alert(1)", "http://example.com", "https://", "github.com/exemple", "https://moi@example.com", "data:text/html,a"})
    @DisplayName("SEC-07 : seule une adresse en https:// entre dans le pied de page")
    void onlySafeLinks(String link) {
        assertThat(harold.post("/api/contact", "github", link).problem()).isEqualTo("NOT_A_LINK");
        assertThat(harold.post("/api/contact", "linkedin", link).problem()).isEqualTo("NOT_A_LINK");
        assertThat(harold.post("/api/contact", "email", link).problem()).isEqualTo("NOT_AN_EMAIL");
        assertThat(journal()).isEmpty();
    }

    @Test
    @DisplayName("SEC-07 : un texte piégé reste un texte dans le titre, la description et la page")
    void trapsStayText() {
        String trap = "</title><script>alert(1)</script>\"> ${7777*7} [[${7777*7}]]";
        Map<String, Object> texts = texts(EditablePage.ABOUT);
        for (String field : List.of("top.title", "google.title", "google.description")) {
            texts.put(field, text(trap, trap));
        }
        save(EditablePage.ABOUT, texts, true);
        assertThat(publish(EditablePage.ABOUT).status()).isEqualTo(200);
        assertThat(visitor().get("/fr/a-propos").body()).doesNotContain("<script>alert", "54439").contains("&lt;script&gt;alert(1)");
        assertThat(harold.post("/api/contact", "email", "a@b.fr?bcc=c@d.fr").problem()).isEqualTo("NOT_AN_EMAIL");
    }

    @Test
    @DisplayName("Choix 12, D-3.2 : les textes validés se chargent et vont en ligne, avec le nom complet pour Google")
    void validatedTextsAreLoaded() throws IOException {
        String file = json.writeValueAsString(Map.of("settings", Map.of("FULL_NAME", "Harold Exemple"),
                "pages", Map.of("BLOG", texts(EditablePage.BLOG), "CONTACT", Map.of("top.title", text("Écrivez", "Write")))));
        assertThat(load(file)).contains("Blog : en ligne.", "Contact : champs vides remplis.");
        assertThat(visitor().get("/fr/blog").body()).contains("<title>Blog, google.title</title>");
        assertThat(visitor().get("/fr/a-propos").body()).contains("<title>À propos · Harold Exemple</title>");
        assertThat(visitor().get("/fr/contact").body()).doesNotContain("Écrivez</h1>");
        assertThat(load(file)).contains("Blog : rien à ajouter.", "Contact : rien à ajouter.");
    }

    @Test
    @DisplayName("Choix 12 : un texte écrit par Harold n'est jamais remplacé")
    void loadingNeverOverwrites() throws IOException {
        save(EditablePage.BLOG, Map.of("top.title", text("Mon titre", "")), true);
        harold.post("/api/contact", "github", "https://github.com/moi");
        String output = load(json.writeValueAsString(Map.of("settings", Map.of("GITHUB", "https://github.com/fichier", "EMAIL", "fichier@example.com"),
                "pages", Map.of("BLOG", texts(EditablePage.BLOG)))));
        assertThat(output).contains("Blog : champs vides remplis.");
        JsonNode page = harold.get("/api/pages/BLOG").json();
        assertThat(page.path("content").path("texts").path("top.title").path("fr").asString()).isEqualTo("Mon titre");
        assertThat(page.path("content").path("texts").path("top.title").path("en").asString()).isEmpty();
        assertThat(page.path("content").path("texts").path("top.phrase").path("fr").asString()).isEqualTo("Blog, top.phrase");
        // Rien n'est en ligne sans que Harold ait relu.
        assertThat(visitor().get("/fr/blog").body()).doesNotContain("Blog, top").contains("https://github.com/moi", "fichier@example.com");
    }
}

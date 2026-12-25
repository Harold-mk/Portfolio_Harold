package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.media.TestFiles;
import dev.harold.portfolio.core.page.EditablePage;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** L'accueil et le CV, avec des contenus inventés (P-01, P-02, P-11). */
class HomeTests extends AdminTest {

    private static final Pattern FEATURED = Pattern.compile("(?s)<a class=\"phare\".*?<h3>(.*?)</h3>");

    private Browser harold;
    private List<String> categories;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        categories = new ArrayList<>();
        harold.get("/api/categories").json().forEach(category -> categories.add(category.path("id").asString()));
    }

    private void write(boolean searchShown, Map<String, Object> texts) {
        int version = harold.get("/api/pages/HOME").json().path("version").asInt();
        Answer saved = harold.post("/api/pages/HOME", "version", version, "content", Map.of("texts", texts, "searchShown", searchShown));
        Answer answer = harold.post("/api/pages/HOME/publish", "version", saved.json().path("version").asInt());
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
    }

    private static Map<String, Object> texts() {
        var texts = new LinkedHashMap<String, Object>();
        texts.put("top.title", text("Bonjour à tous.", "Hello everyone."));
        texts.put("top.phrase", text("Une phrase sur les [[grands nombres]], pour essayer.", "A sentence about [[large numbers]], as a trial."));
        texts.put("search.phrase", text("Je cherche une [[mission inventée]] en mars.", "I am looking for an [[invented mission]] in March."));
        texts.put("goal.text", text("Une première phrase, avec [[un mot]]. Une seconde phrase.", "A first sentence, with [[a word]]. A second sentence."));
        texts.put("google.title", text("Titre pour Google", "Title for Google"));
        texts.put("google.description", text("Description pour Google", "Description for Google"));
        return texts;
    }

    private String project(String name, String month, int place) {
        Answer created = harold.post("/api/projects", "content", ProjectForms.minimal(name, name + " EN", month, categories.getFirst()), "homePlace", place);
        String id = created.json().path("id").asString();
        assertThat(harold.post("/api/projects/" + id + "/publish", "version", 1).status()).isEqualTo(200);
        return id;
    }

    private List<String> featured() {
        return FEATURED.matcher(home()).results().map(found -> found.group(1)).toList();
    }

    private String home() {
        return visitor().get("/fr").body();
    }

    private HttpResponse<InputStream> download(String... headers) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/cv"));
        if (headers.length > 0) {
            request.headers(headers);
        }
        return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
    }

    @Test
    @DisplayName("P-01, P-02, U-01 : chaque texte saisi se lit sur l'accueil, dans l'ordre et dans les deux langues")
    void everyTextIsRead() {
        write(true, texts());
        assertThat(home()).containsSubsequence("<title>Titre pour Google</title>", "Bonjour à tous.</h1>", "Une phrase sur les ", "grands nombres</span></mark>",
                ",</span> pour essayer.", "Je cherche une ", "<b>mission inventée</b>", " en mars.", "Me contacter", "Mon projet</h2>", "Une première phrase, avec ",
                "un mot</span></mark>", "<i>", "Une seconde phrase.", "</i>");
        assertThat(visitor().get("/en").body()).containsSubsequence("Hello everyone.</h1>", "large numbers</span></mark>", "<b>invented mission</b>", "Contact me",
                "My goal</h2>", "A first sentence, with ", "<i>", "A second sentence.", "</i>").doesNotContain("Bonjour", "Une phrase");
    }

    @Test
    @DisplayName("V-10 : les projets choisis d'abord, dans leur ordre, puis les plus récents selon leur date")
    void featuredProjects() {
        project("Janvier", "2026-01", 0);
        project("Mars", "2026-03", 0);
        project("Mai", "2026-05", 0);
        project("Juillet", "2026-07", 0);
        // Un vieux projet ajouté en dernier ne passe pas devant.
        project("Ancien", "2020-01", 0);
        assertThat(featured()).containsExactly("Juillet", "Mai", "Mars");

        project("Choisi un", "2021-01", 1);
        assertThat(featured()).containsExactly("Choisi un", "Juillet", "Mai");
        project("Choisi deux", "2020-02", 2);
        assertThat(featured()).containsExactly("Choisi un", "Choisi deux", "Juillet");
        String third = project("Choisi trois", "2020-03", 1);
        assertThat(featured()).containsExactly("Choisi trois", "Choisi un", "Choisi deux");

        harold.post("/api/projects/" + third + "/withdraw");
        assertThat(featured()).containsExactly("Choisi un", "Choisi deux", "Juillet");
        assertThat(home()).contains("href=\"/fr/realisations/choisi-un\"", "juillet 2026", "Une phrase sur « Juillet ».".replace("« ", "«\u00a0").replace(" »", "\u00a0»"));
    }

    @Test
    @DisplayName("P-05 : l'image d'un projet phare, ou le dessin de sa catégorie")
    void featuredCover() throws Exception {
        project("Sans image", "2026-01", 2);
        String image = harold.upload("/api/images", "essai.png", TestFiles.image("png", 1600, 1000)).json().path("id").asString();
        harold.post("/api/images/" + image + "/description", "french", "Deux couleurs.", "english", "Two colours.");
        Map<String, Object> content = ProjectForms.minimal("Avec image", "With image", "2026-02", categories.getFirst());
        content.put("image", image);
        String id = harold.post("/api/projects", "content", content, "homePlace", 1).json().path("id").asString();
        assertThat(harold.post("/api/projects/" + id + "/publish", "version", 1).status()).isEqualTo(200);
        assertThat(home()).containsSubsequence("class=\"phare\"", "<img", "srcset=\"/images/", "Avec image</h3>", "class=\"phare\"", "covers", "Sans image</h3>");
    }

    @Test
    @DisplayName("Fiche 4, choix 6 : un bloc sans contenu ne s'affiche pas, et sans CV son bouton disparaît")
    void emptyBlocksAreHidden() {
        assertThat(home()).contains("Me contacter").doesNotContain("Mon projet", "Mes compétences", "Mes projets phares", "Télécharger mon CV", "/cv\"");
        write(true, texts());
        assertThat(home()).contains("Mon projet").doesNotContain("Mes compétences", "Mes projets phares", "Télécharger mon CV");
    }

    @Test
    @DisplayName("P-02 : un domaine paraît dès qu'il contient une compétence, avec sa formule")
    void domainsWithASkill() {
        harold.post("/api/domains", "domains", List.of(
                Map.of("name", text("Données", "Data"), "formula", " y = f(x) "), Map.of("name", text("Vide", "Empty")), Map.of("name", text("Logiciel", "Software"))));
        JsonNode domains = harold.get("/api/domains").json();
        assertThat(domains.get(0).path("formula").asString()).isEqualTo("y = f(x)");
        assertThat(domains.get(1).path("formula").asString()).isEmpty();
        assertThat(home()).doesNotContain("Mes compétences");
        for (int place : List.of(0, 2)) {
            assertThat(harold.post("/api/skills", "domain", domains.get(place).path("id").asString(), "name", text("Essai", "Trial"), "projects", List.of())
                    .status()).isEqualTo(200);
        }
        assertThat(home()).containsSubsequence("Mes compétences</h2>", "href=\"/fr/a-propos\"", "Données", "y = f(x)", "Logiciel").doesNotContain(">Vide<");
        assertThat(visitor().get("/en").body()).containsSubsequence("My skills</h2>", "Data", "Software");
    }

    @Test
    @DisplayName("P-01 : une recherche masquée quitte l'accueil")
    void hiddenSearch() {
        write(false, texts());
        assertThat(home()).contains("Bonjour à tous.").doesNotContain("Je cherche", "mission inventée");
    }

    @Test
    @DisplayName("P-11, R-05, U-06 : le CV se télécharge à une adresse fixe, sans e-mail, et le nouveau remplace l'ancien")
    void cvDownload() throws Exception {
        assertThat(download().statusCode()).isEqualTo(404);
        byte[] first = TestFiles.plainPdf();
        harold.upload("/api/cv", "CV été 2026.pdf", first);
        assertThat(home()).contains("href=\"/cv\"", "Télécharger mon CV");

        HttpResponse<InputStream> answer = download();
        assertThat(answer.statusCode()).isEqualTo(200);
        assertThat(answer.body().readAllBytes()).isEqualTo(first);
        assertThat(answer.headers().firstValue("Content-Type")).hasValue("application/pdf");
        assertThat(answer.headers().firstValue("Content-Disposition").orElseThrow()).startsWith("attachment;").contains("filename*=UTF-8''CV%20%C3%A9t%C3%A9%202026.pdf");
        // Choix 8 : le numéro de téléphone n'est que dans ce fichier, et Google ne doit pas le montrer.
        assertThat(answer.headers().firstValue("X-Robots-Tag")).hasValue("noindex");
        String mark = answer.headers().firstValue("ETag").orElseThrow();
        assertThat(download("If-None-Match", mark).statusCode()).isEqualTo(304);

        byte[] second = TestFiles.pdf(document -> document.getDocumentInformation().setTitle("Un autre CV"));
        harold.upload("/api/cv", "nouveau.pdf", second);
        HttpResponse<InputStream> replaced = download("If-None-Match", mark);
        assertThat(replaced.statusCode()).isEqualTo(200);
        assertThat(replaced.body().readAllBytes()).isEqualTo(second).isNotEqualTo(first);
    }

    @Test
    @DisplayName("SEC-07 : un texte piégé s'affiche comme du texte, dans chaque champ de l'accueil")
    void trappedTexts() {
        String trap = "<script>alert(1)</script><img src=x onerror=alert(1)>";
        Map<String, Object> texts = texts();
        texts.replaceAll((field, text) -> text(field + trap + " [[" + trap + "]]", field + trap + " [[" + trap + "]]"));
        write(true, texts);
        harold.post("/api/domains", "domains", List.of(Map.of("name", text(trap, trap), "formula", trap)));
        harold.post("/api/skills", "domain", harold.get("/api/domains").json().get(0).path("id").asString(), "name", text(trap, trap), "projects", List.of());
        project(trap, "2026-01", 1);
        for (String path : List.of("/fr", "/en")) {
            String page = visitor().get(path).body();
            assertThat(page).as(path).doesNotContain("<script>alert", "<img src=x").contains("&lt;script&gt;");
            EditablePage.HOME.fields().forEach(field -> assertThat(page).as(field).contains(field + "&lt;script&gt;"));
        }
    }
}

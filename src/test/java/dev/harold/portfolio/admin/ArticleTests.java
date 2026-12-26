package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ArticleForms.block;
import static dev.harold.portfolio.admin.ArticleForms.picture;
import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.media.TestFiles;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;

class ArticleTests extends AdminTest {

    private Browser harold;
    private String learning;
    private String finance;
    private String tips;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        database.sql("delete from journal").update();
        JsonNode tags = harold.get("/api/tags").json();
        learning = tags.get(0).path("id").asString();
        finance = tags.get(2).path("id").asString();
        tips = tags.get(4).path("id").asString();
    }

    /** Une image avec sa description française seulement, comme il suffit pour un article. */
    private String image(boolean described) {
        String id = harold.upload("/api/images", "carte.png", TestFiles.image("png", 800, 500)).json().path("id").asString();
        if (described) {
            harold.post("/api/images/" + id + "/description", "french", "Une carte.", "english", "");
        }
        return id;
    }

    private JsonNode create(Map<String, Object> content) {
        Answer answer = harold.post("/api/articles", "content", content);
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json();
    }

    private Answer save(JsonNode article, Map<String, Object> content) {
        return harold.post(address(article), "version", article.path("version").asInt(), "content", content);
    }

    private Answer publish(JsonNode article) {
        return harold.post(address(article) + "/publish", "version", article.path("version").asInt());
    }

    private JsonNode online(Map<String, Object> content) {
        Answer answer = publish(create(content));
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json();
    }

    private static String address(JsonNode article) {
        return "/api/articles/" + article.path("id").asString();
    }

    private static List<String> missing(Answer refusal) {
        assertThat(refusal.status()).as(refusal.body()).isEqualTo(422);
        assertThat(refusal.problem()).isEqualTo("INCOMPLETE");
        var fields = new ArrayList<String>();
        refusal.json().path("fields").forEach(field -> {
            assertThat(field.path("language").asString()).isEqualTo("FRENCH");
            fields.add(field.path("field").asString());
        });
        return fields;
    }

    private static Map<String, Object> with(Map<String, Object> content, String field, Object value) {
        var changed = new LinkedHashMap<>(content);
        changed.put(field, value);
        return changed;
    }

    private List<Map<String, Object>> tags() {
        var tags = new ArrayList<Map<String, Object>>();
        harold.get("/api/tags").json().forEach(tag -> tags.add(new LinkedHashMap<>(Map.of("id", tag.path("id").asString(), "name", tag.path("name").asString(),
                "drawing", tag.path("drawing").asString()))));
        return tags;
    }

    @Test
    @DisplayName("A-04, R-19 : chaque élément d'un article est gardé, et le brouillon ne change pas la copie en ligne")
    void articlesAreKept() {
        Map<String, Object> content = ArticleForms.complete(image(true), image(true), learning, finance);
        JsonNode article = create(content);
        assertThat(article.path("status").asString()).isEqualTo("DRAFT");
        assertThat(article.path("addresses").path("french").asString()).isEqualTo("/fr/blog/comment-un-modele-apprend");
        assertThat(article.path("addresses").path("english").asString()).isEqualTo("/en/blog/comment-un-modele-apprend");
        JsonNode blocks = harold.get(address(article)).json().path("content").path("blocks");
        assertThat(blocks).hasSize(14);
        assertThat(blocks.get(0).path("html").asString()).isEqualTo(((Map<?, ?>) ((List<?>) content.get("blocks")).getFirst()).get("html"));
        assertThat(blocks.get(7).path("curves").get(1).path("values").get(1).isNull()).isTrue();
        assertThat(blocks.get(11).path("text").asString()).isEqualTo("if a < b:\n    print(\"a & b\")\n");

        JsonNode published = publish(article).json();
        assertThat(published.path("status").asString()).isEqualTo("ONLINE");
        JsonNode changed = save(published, with(content, "title", "Un autre titre")).json();
        assertThat(changed.path("status").asString()).isEqualTo("CHANGED");
        assertThat(database.sql("select published ->> 'title' from article").query(String.class).single()).isEqualTo("Comment un modèle apprend");
        // Son adresse est fixée à la première mise en ligne.
        assertThat(publish(changed).json().path("addresses").path("french").asString()).isEqualTo("/fr/blog/comment-un-modele-apprend");
        assertThat(journal()).containsExactly("CONTENT_PUBLISHED", "CONTENT_UPDATED");
    }

    @Test
    @DisplayName("V-07, V-13 : un article retiré garde sa date et son adresse, un article supprimé disparaît")
    void withdrawalAndDeletion() {
        JsonNode article = online(ArticleForms.minimal("Un article", image(true), finance));
        String date = harold.get("/api/articles").json().get(0).path("publishedAt").asString();
        clock.advance(Duration.ofDays(3));
        harold = signIn(firefox());
        JsonNode withdrawn = harold.post(address(article) + "/withdraw").json();
        assertThat(withdrawn.path("status").asString()).isEqualTo("DRAFT");
        assertThat(withdrawn.path("online").asBoolean()).isFalse();
        // Choix 6 : la date reste celle de la première mise en ligne.
        assertThat(publish(withdrawn).status()).isEqualTo(200);
        assertThat(harold.get("/api/articles").json().get(0).path("publishedAt").asString()).isEqualTo(date);

        assertThat(harold.post(address(article) + "/delete").status()).isEqualTo(204);
        assertThat(harold.get(address(article)).status()).isEqualTo(404);
        assertThat(harold.get("/api/articles").json()).isEmpty();
        assertThat(harold.get("/api/images").json()).hasSize(1);
        assertThat(journal()).endsWith("CONTENT_WITHDRAWN", "CONTENT_PUBLISHED", "CONTENT_DELETED");
    }

    @Test
    @DisplayName("V-07, R-06 : chaque élément obligatoire retiré tour à tour empêche la mise en ligne, et le bon endroit est nommé")
    void everythingRequiredIsAsked() {
        String described = image(true);
        String undescribed = image(false);
        Map<String, Object> content = ArticleForms.complete(described, described, learning);
        assertThat(missing(publish(create(Map.of())))).containsExactly("cover", "title", "phrase", "tags", "text");
        assertThat(missing(publish(create(with(content, "cover", null))))).containsExactly("cover");
        assertThat(missing(publish(create(with(content, "cover", undescribed))))).containsExactly("cover.description");
        assertThat(missing(publish(create(with(content, "title", "  "))))).containsExactly("title");
        assertThat(missing(publish(create(with(content, "phrase", ""))))).containsExactly("phrase");
        assertThat(missing(publish(create(with(content, "tags", List.of()))))).containsExactly("tags");
        assertThat(missing(publish(create(with(content, "blocks", List.of(block("PARAGRAPH", "html", " "), block("HEADING", "text", "Titre"))))))).containsExactly("text");

        Map<String, Object> paragraph = block("PARAGRAPH", "html", "Un paragraphe.");
        var formula = block("FORMULA", "latex", "x", "spoken", "", "terms", List.of(Map.of("mathml", "<math><mi>x</mi></math>")));
        var chart = block("CHART", "marks", List.of("1", "2"), "curves", List.of(Map.of("name", "a", "values", List.of(1, 2))));
        var trio = block("PICTURES", "pictures", List.of(picture(described, "", ""), picture(null, "", ""), picture(undescribed, "", "")));
        assertThat(missing(publish(create(with(content, "blocks", List.of(paragraph, formula, chart, trio)))))).containsExactly("blocks.1.spoken", "blocks.2.spoken",
                "blocks.3.pictures", "blocks.3.description");
        // Un élément ajouté puis laissé vide ne bloque rien : il ne s'affiche pas.
        List<Object> empty = List.of(paragraph, block("FORMULA"), block("CHART"), block("TABLE"), block("CODE"), block("QUOTE"), block("LIST"), block("PICTURES"), block("TAKEAWAYS"));
        assertThat(publish(create(with(content, "blocks", empty))).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("Choix 4 : deux titres identiques donnent deux adresses")
    void addressesAreUnique() {
        String cover = image(true);
        assertThat(online(ArticleForms.minimal("L'été à Noël ?", cover, finance)).path("addresses").path("french").asString()).isEqualTo("/fr/blog/l-ete-a-noel");
        assertThat(create(ArticleForms.minimal("L'été, à Noël", cover, finance)).path("addresses").path("english").asString()).isEqualTo("/en/blog/l-ete-a-noel-2");
        assertThat(online(ArticleForms.minimal("L'été, à Noël", cover, finance)).path("addresses").path("french").asString()).isEqualTo("/fr/blog/l-ete-a-noel-2");
        assertThat(create(Map.of()).path("addresses").path("french").asString()).isEqualTo("/fr/blog/article");
    }

    @Test
    @DisplayName("R-19 : un article changé sur un autre appareil n'est pas écrasé sans une réponse de Harold")
    void twoDevices() {
        Map<String, Object> content = ArticleForms.minimal("Article", image(true), finance);
        JsonNode onComputer = create(content);
        save(onComputer, with(content, "phrase", "Écrite au téléphone"));
        Answer refusal = save(onComputer, with(content, "phrase", "Écrite à l'ordinateur"));
        assertThat(refusal.status()).isEqualTo(409);
        assertThat(refusal.problem()).isEqualTo("CHANGED_ELSEWHERE");
        assertThat(publish(onComputer).status()).isEqualTo(409);
        assertThat(harold.get(address(onComputer)).json().path("content").path("phrase").asString()).isEqualTo("Écrite au téléphone");
        Answer forced = harold.post(address(onComputer), "version", 1, "content", with(content, "phrase", "Écrite à l'ordinateur"), "force", true);
        assertThat(forced.json().path("content").path("phrase").asString()).isEqualTo("Écrite à l'ordinateur");
    }

    @Test
    @DisplayName("A-03 : la liste montre les brouillons d'abord, avec le dessin de la première étiquette")
    void list() {
        String cover = image(true);
        online(ArticleForms.minimal("Ancien", cover, tips, finance));
        clock.advance(Duration.ofMinutes(5));
        online(ArticleForms.minimal("Récent", cover, finance));
        create(Map.of("title", "Brouillon"));
        var rows = harold.get("/api/articles").json();
        assertThat(List.of(rows.get(0).path("title").asString(), rows.get(1).path("title").asString(), rows.get(2).path("title").asString()))
                .containsExactly("Brouillon", "Récent", "Ancien");
        assertThat(rows.get(0).path("drawing").isNull()).isTrue();
        assertThat(rows.get(2).path("drawing").asString()).isEqualTo("TIPS");
        assertThat(rows.get(2).path("tags")).hasSize(2);
    }

    @Test
    @DisplayName("V-12, R-18 : la seule étiquette d'un article ne se supprime pas, et l'article est nommé")
    void onlyTagStays() {
        String cover = image(true);
        online(ArticleForms.minimal("Seul", cover, tips));
        JsonNode both = online(ArticleForms.minimal("Deux étiquettes", cover, tips, finance));
        List<Map<String, Object>> withoutTips = tags().subList(0, 4);

        Answer refusal = harold.post("/api/tags", "tags", withoutTips);
        assertThat(refusal.status()).isEqualTo(422);
        assertThat(refusal.problem()).isEqualTo("ONLY_TAG");
        assertThat(refusal.json().path("uses")).hasSize(1);
        assertThat(refusal.json().path("uses").get(0).asString()).isEqualTo("Seul");
        assertThat(tags()).hasSize(5);

        harold.get("/api/articles").json().forEach(row -> {
            if (row.path("title").asString().equals("Seul")) {
                harold.post(address(row) + "/delete");
            }
        });
        assertThat(harold.post("/api/tags", "tags", withoutTips).status()).isEqualTo(200);
        JsonNode kept = harold.get(address(both)).json();
        assertThat(kept.path("content").path("tags")).hasSize(1);
        assertThat(kept.path("status").asString()).isEqualTo("ONLINE");
        assertThat(journal()).endsWith("CONTENT_DELETED", "SETTINGS_CHANGED");
    }

    @Test
    @DisplayName("R-18 : une étiquette a son nom en français, son dessin et son rang")
    void tagsChange() {
        assertThat(tags()).extracting(tag -> tag.get("name")).containsExactly("Machine Learning", "Intelligence artificielle", "Finance", "Actualité", "Astuces");
        List<Map<String, Object>> tags = tags();
        tags.addFirst(Map.of("name", " Statistiques ", "drawing", "LEARNING"));
        JsonNode changed = harold.post("/api/tags", "tags", tags).json();
        assertThat(changed).hasSize(6);
        assertThat(changed.get(0).path("name").asString()).isEqualTo("Statistiques");
        assertThat(harold.get("/api/tags").json()).isEqualTo(changed);
        tags.addFirst(Map.of("name", " "));
        assertThat(harold.post("/api/tags", "tags", tags).problem()).isEqualTo("NAME_MISSING");
        assertThat(harold.post("/api/tags", "tags", List.of()).problem()).isEqualTo("NAME_MISSING");
    }

    @Test
    @DisplayName("R-21 : une compétence est reliée à un article, et reste quand il est supprimé")
    void skillsLeadToArticles() {
        String article = create(Map.of("title", "Un article")).path("id").asString();
        String domain = harold.post("/api/domains", "domains", List.of(Map.of("name", text("Données", "Data")))).json().get(0).path("id").asString();
        Answer answer = harold.post("/api/skills", "domain", domain, "name", text("Gradient", "Gradient"), "projects", List.of(), "article", article);
        JsonNode skill = answer.json().get(0).path("skills").get(0);
        assertThat(skill.path("article").asString()).isEqualTo(article);
        harold.post("/api/articles/" + article + "/delete");
        JsonNode kept = harold.get("/api/domains").json().get(0).path("skills").get(0);
        assertThat(kept.path("article").isNull()).isTrue();
        // Un article supprimé sur un autre appareil est oublié sans erreur.
        assertThat(harold.post("/api/skills/" + kept.path("id").asString(), "domain", domain, "name", text("Gradient", "Gradient"), "projects", List.of(),
                "article", article).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("U-11 : les images d'un article ne se suppriment pas, et l'article est nommé")
    void usedImagesStay() {
        String cover = image(true);
        String shown = image(true);
        create(ArticleForms.complete(cover, shown, finance));
        for (String used : List.of(cover, shown)) {
            Answer refusal = harold.post("/api/images/" + used + "/delete");
            assertThat(refusal.problem()).isEqualTo("USED");
            assertThat(refusal.json().path("uses")).hasSize(1);
            assertThat(refusal.json().path("uses").get(0).asString()).isEqualTo("Comment un modèle apprend");
        }
    }

    @ParameterizedTest
    @DisplayName("SEC-07 : un article piégé est nettoyé avant d'entrer dans la base")
    @ValueSource(strings = {"<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<svg/onload=alert(1)>", "<a href=\"javascript:alert(1)\">x</a>",
            "<math><mi href=\"javascript:alert(1)\" onclick=\"alert(1)\">x</mi></math>", "<strong onmouseover=\"alert(1)\" style=\"position:fixed\">x</strong>"})
    void trapsNeverReachTheDatabase(String trap) {
        create(with(ArticleForms.minimal("Piège", null), "blocks", List.of(block("PARAGRAPH", "html", trap), block("LIST", "items", List.of(trap)),
                block("QUOTE", "html", trap), block("TAKEAWAYS", "items", List.of(trap)), block("FORMULA", "terms", List.of(Map.of("mathml", trap))))));
        assertThat(database.sql("select draft::text from article").query(String.class).single()).doesNotContain("script", "onerror", "onload", "onclick", "onmouseover", "style",
                "<img", "<svg");
    }

    @Test
    @DisplayName("SEC-13 : un article illisible ou trop long est refusé, sans détail technique, et rien ne s'ouvre sans session")
    void brokenContentIsRefused() {
        for (String body : List.of("{\"content\":{\"title\":{}}}", "{\"content\":{\"blocks\":[{\"kind\":\"java.lang.Runtime\"}]}}", "{\"content\":{\"blocks\":[{\"text\":\"x\"}]}}",
                "{\"content\":{\"cover\":\"../../secret\"}}")) {
            Answer answer = harold.send("POST", "/api/articles", body);
            assertThat(answer.status()).as(body).isEqualTo(400);
            assertThat(answer.body()).doesNotContain("Exception", "jackson", "dev.harold", "trace");
        }
        assertThat(harold.post("/api/articles", "content", Map.of("title", "x".repeat(500_001))).problem()).isEqualTo("TOO_LONG");
        String id = create(Map.of("title", "Secret", "tags", List.of("00000000-0000-0000-0000-000000000000"))).path("id").asString();
        assertThat(harold.get("/api/articles/" + id).json().path("content").path("tags")).isEmpty();
        for (String path : List.of("/api/articles", "/api/articles/" + id, "/api/tags")) {
            assertThat(firefox().get(path).status()).isEqualTo(401);
            assertThat(visitor().get(path).status()).isEqualTo(404);
        }
    }
}

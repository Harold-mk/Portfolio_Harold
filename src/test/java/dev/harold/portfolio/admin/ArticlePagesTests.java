package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ArticleForms.block;
import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.media.TestFiles;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.JsonNode;

/** La page d'un article, le blog et les endroits qui y mènent, avec des articles inventés. */
class ArticlePagesTests extends AdminTest {

    private static final String MATHML = "<math";

    private Browser harold;
    private String learning;
    private String intelligence;
    private String finance;
    private String cover;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        JsonNode tags = harold.get("/api/tags").json();
        learning = tags.get(0).path("id").asString();
        intelligence = tags.get(1).path("id").asString();
        finance = tags.get(2).path("id").asString();
        cover = image();
    }

    private String image() {
        String id = harold.upload("/api/images", "carte.png", TestFiles.image("png", 1200, 700)).json().path("id").asString();
        harold.post("/api/images/" + id + "/description", "french", "Une carte inventée.", "english", "");
        return id;
    }

    private String draft(Map<String, Object> content) {
        Answer answer = harold.post("/api/articles", "content", content);
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json().path("id").asString();
    }

    /** Met un brouillon en ligne et rend son adresse, sans la langue. */
    private String publish(String id) {
        Answer answer = harold.post("/api/articles/" + id + "/publish", "version", harold.get("/api/articles/" + id).json().path("version").asInt());
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json().path("addresses").path("french").asString().substring("/fr".length());
    }

    private String online(String title, String... tags) {
        return publish(draft(ArticleForms.minimal(title, cover, tags)));
    }

    private Map<String, Object> withBlocks(String title, List<Object> blocks) {
        Map<String, Object> content = ArticleForms.minimal(title, cover, learning);
        content.put("blocks", blocks);
        return content;
    }

    private String page(String path) {
        Answer answer = visitor().get(path);
        assertThat(answer.status()).as(path).isEqualTo(200);
        return answer.body();
    }

    private void wait(Duration time) {
        clock.advance(time);
        harold = signIn(firefox());
    }

    private static List<String> all(String page, String pattern) {
        return Pattern.compile(pattern, Pattern.DOTALL).matcher(page).results().map(found -> found.group(1)).toList();
    }

    private static String contentOf(String page) {
        return page.substring(page.indexOf("<main"), page.indexOf("</main>"));
    }

    /** Ce qui se lit : le nom d'une classe est en français partout. */
    private static String withoutClasses(String content) {
        return content.replaceAll("class=\"[^\"]*\"", "");
    }

    @Test
    @DisplayName("B-01, B-04, U-08 : chaque élément de l'article est écrit dans l'ordre, avec ses balises")
    void everyElementIsWritten() {
        String article = contentOf(page("/fr" + publish(draft(ArticleForms.complete(cover, image(), learning, finance)))));
        assertThat(article).containsSubsequence("Tous les articles", "<h1", "Comment un modèle apprend</h1>", "class=\"chapeau\"", "Machine Learning</a>", "Finance</a>", "<time",
                "1 min <span class=\"duree-mot\">de lecture</span>", "alt=\"Une carte inventée.\"", "Dans cet article",
                "<dfn>descente de gradient</dfn>", "<strong>bas</strong>", "pas à pas</span></mark>", MATHML, "</math>,</span>", "<a href=\"https://example.com/\" rel=\"noopener\">recommence</a>",
                "role=\"note\"><b>gradient</b>", "la pente du terrain",
                "<h2 id=\"mesurer-l-erreur\">Mesurer l’erreur</h2>", "role=\"img\" aria-label=\"a égale b\"", "le résultat</em>", "<span class=\"cle\">", "la donnée</em>",
                "<h3>Une remarque</h3>", "<ul class=\"points\"><li>Un point</li><li>Un <em>autre</em> point</li></ul>",
                "class=\"trois\"", "Trop petit</b>", "Trois pas.</figcaption>", "data-chart=", "L’erreur baisse</h3>", "Deux essais.</figcaption>",
                "«\u00a0Un modèle simple est un bon début.\u00a0»", "Une autrice inventée</p>", "Les essais.</figcaption>",
                "Python</span>", "if a &lt; b:\n    print(&quot;a &amp; b&quot;)</code>", "<h2 id=\"ce-qu-il-faut-retenir\">", "Ce qu’il faut retenir</h2>", "<li>Le pas compte.</li>",
                "href=\"#contenu\"", "Revenir au début").doesNotContain("data-latex", "data-note", ">null");
    }

    @Test
    @DisplayName("B-01 : le tableau aligne ses nombres, et chaque valeur d'un graphique se lit aussi dans un tableau")
    void tablesAndValues() {
        String article = page("/fr" + publish(draft(ArticleForms.complete(cover, cover, learning))));
        assertThat(all(article, "<th scope=\"col\"( class=\"nombre\")?>(?:Pas|Erreur)</th>")).hasSize(2);
        assertThat(article).contains("<th scope=\"col\" class=\"nombre\">Erreur</th>", "<td class=\"nombre\">1\u00a0250,5</td>", "<th scope=\"row\">10</th>", ">2,5</td>", ">–</td>",
                ">-0,5</td>", ">Étape</th>");
        assertThat(article).contains("&quot;spoken&quot;:&quot;Les deux courbes descendent.&quot;");
    }

    @ParameterizedTest
    @CsvSource({"2, 0", "3, 3", "10, 10"})
    @DisplayName("U-08 : le sommaire paraît à partir de trois parties, et deux titres identiques ont deux adresses")
    void summaryNeedsThreeParts(int titles, int shown) {
        var blocks = new ArrayList<Object>(List.of(block("PARAGRAPH", "html", "Un paragraphe."), block("SUBHEADING", "text", "Un sous-titre")));
        IntStream.range(0, titles).forEach(i -> blocks.add(block("HEADING", "text", "Même titre")));
        String article = page("/fr" + publish(draft(withBlocks("Un article", blocks))));
        List<String> links = all(article, "<li><a href=\"#([^\"]+)\">");
        assertThat(links).hasSize(shown).doesNotHaveDuplicates().allSatisfy(id -> assertThat(article).contains("<h2 id=\"" + id + "\">"));
        assertThat(article.contains("data-summary")).isEqualTo(shown > 0);
    }

    @Test
    @DisplayName("B-01 : un article qui n'a que le nécessaire n'annonce rien de vide")
    void minimalArticle() {
        String article = contentOf(page("/fr" + online("Un article court", learning)));
        assertThat(article).contains("Un article court</h1>", "Un paragraphe.</p>", "Revenir au début").doesNotContain("Dans cet article", "retenir", "data-lens", "<h2", "<h3", "<figure");
    }

    @Test
    @DisplayName("B-09, R-06, Q-01 : sur la page anglaise, tout est en anglais, sauf l'article et ses étiquettes, annoncés comme français")
    void englishPages() {
        String address = publish(draft(ArticleForms.complete(cover, cover, learning)));
        String article = contentOf(page("/en" + address));
        assertThat(article).contains("All articles", "1 min <span class=\"duree-mot\">read</span>", "In French</span></mark>", "In this article", "Back to top", ">Copy</button>", "data-copied=\"Copied\"", "December",
                        "data-text lang=\"fr\"", "<ol lang=\"fr\">", "lang=\"fr\">Machine Learning</a>")
                .doesNotContain("Tous les articles", "de lecture", "Dans cet article", "Revenir", "Copier", "décembre");
        assertThat(article).containsPattern("<h1[^>]* lang=\"fr\"").containsPattern("class=\"chapeau\" lang=\"fr\"").containsPattern("<button[^>]*lang=\"en\"[^>]*>Copy");

        String blog = contentOf(page("/en/blog"));
        assertThat(blog).contains("Articles in French.", "All articles", ">read</span>", "new</i>", "December", "Show more articles", "knowledge =");
        assertThat(withoutClasses(blog)).doesNotContain("Tous", "nouveau", "écembre", "savoir");
        assertThat(blog).containsPattern("<h4 lang=\"fr\">").containsPattern("<span lang=\"fr\">Machine Learning</span>");
        assertThat(contentOf(page("/fr" + address)) + contentOf(page("/fr/blog"))).doesNotContain("In French", "in French", "lang=");
        assertThat(contentOf(page("/en"))).contains("Latest articles", "in French</i>", "Go to the blog").doesNotContain("Mes derniers articles");
    }

    @Test
    @DisplayName("Q-05 : les deux adresses d'un article se citent, et la page française est la principale")
    void frenchPageIsTheMainOne() {
        String address = online("Un article", learning);
        for (String language : List.of("fr", "en")) {
            assertThat(page("/" + language + address)).contains("<link rel=\"canonical\" href=\"http://localhost:8080/fr" + address + "\">",
                    "hreflang=\"fr\" href=\"http://localhost:8080/fr" + address + "\"", "hreflang=\"en\" href=\"http://localhost:8080/en" + address + "\"",
                    "<meta property=\"og:url\" content=\"http://localhost:8080/" + language + address + "\">",
                    "<meta name=\"description\" content=\"Une phrase sur «\u00a0Un article\u00a0».\">");
        }
        assertThat(page("/fr/blog")).doesNotContain("canonical");
    }

    @Test
    @DisplayName("U-08 : le blog sans article le dit, avec un article il le montre en grand")
    void blogGrows() {
        assertThat(page("/fr/blog")).contains("Aucun article pour l’instant.").doesNotContain("data-blog");
        assertThat(page("/en/blog")).contains("No articles yet.");
        assertThat(contentOf(page("/fr"))).doesNotContain("Mes derniers articles");

        online("Premier article", learning);
        assertThat(contentOf(page("/fr/blog"))).contains("class=\"une\"", "Premier article</span></h3>", "Une phrase sur").doesNotContain("Aucun article")
                .containsPattern("data-month hidden");
        wait(Duration.ofDays(1));
        online("Second article", learning);
        String blog = contentOf(page("/fr/blog"));
        assertThat(all(blog, "<h3><span>(.*?)</span></h3>")).containsExactly("Second article");
        assertThat(all(blog, "<h4><span>(.*?)</span></h4>")).containsExactly("Second article", "Premier article");
        assertThat(blog).doesNotContainPattern("data-month hidden");
    }

    @Test
    @DisplayName("U-08, B-02 : les articles sont rangés par mois, et le bouton attend après le huitième")
    void eightArticlesThenMore() {
        for (int i = 1; i <= 10; i++) {
            online("Article " + i, learning);
            wait(Duration.ofDays(9));
        }
        String blog = contentOf(page("/fr/blog"));
        assertThat(all(blog, "<h4><span>(.*?)</span></h4>")).hasSize(10).startsWith("Article 10", "Article 9").endsWith("Article 1");
        assertThat(all(blog, "<li[^>]*(data-later=\"true\")")).hasSize(1);
        List<String> months = all(blog, "data-month[^>]*>\\s*<h3>(.*?) <span>");
        assertThat(months).doesNotHaveDuplicates().hasSizeBetween(3, 4);
    }

    @Test
    @DisplayName("B-03 : seules les étiquettes qui ont un article en ligne sont proposées, dans l'ordre de l'administration")
    void onlyUsedTagsAreOffered() {
        online("Deux étiquettes", finance, learning);
        draft(ArticleForms.minimal("Brouillon", cover, intelligence));
        String blog = page("/fr/blog");
        assertThat(all(blog, "data-filter=\"([^\"]+)\"")).containsExactly(learning, finance);
        assertThat(blog).contains("data-kinds=\"" + finance + " " + learning + "\"", "Finance, Machine Learning</span>").containsPattern("tags-[^\"]+\\.svg#finance\"").doesNotContain("Intelligence artificielle");
    }

    @Test
    @DisplayName("R-20 : « nouveau » est sur le dernier article seulement, passe au suivant, et s'efface après 14 jours")
    void newIsShort() {
        online("Premier", learning);
        assertThat(all(contentOf(page("/fr")), "(<i>nouveau</i>)")).hasSize(1);
        assertThat(all(contentOf(page("/fr/blog")), "(<i>nouveau</i>)")).hasSize(1);
        wait(Duration.ofDays(2));
        online("Second", learning);
        assertThat(all(contentOf(page("/fr")), "<b>([^<]*)<em class=\"note note--nouveau\">")).containsExactly("Second");
        clock.advance(Duration.ofDays(13));
        events.publishEvent(new SiteChanges.SiteChanged());
        assertThat(page("/fr")).contains("nouveau</i>");
        clock.advance(Duration.ofDays(1));
        events.publishEvent(new SiteChanges.SiteChanged());
        assertThat(page("/fr") + page("/fr/blog")).doesNotContain("nouveau</i>");
    }

    @Test
    @DisplayName("V-09 : l'accueil montre les trois derniers articles")
    void homeShowsThree() {
        for (int i = 1; i <= 4; i++) {
            online("Article " + i, learning);
            clock.advance(Duration.ofMinutes(1));
        }
        String home = contentOf(page("/fr"));
        assertThat(all(home, "class=\"article--court\" href=\"/fr(/blog/[^\"]+)\"")).containsExactly("/blog/article-4", "/blog/article-3", "/blog/article-2");
        assertThat(home).contains("Mes derniers articles", "href=\"/fr/blog\">Aller au blog</a>");
    }

    @Test
    @DisplayName("R-21 : dans « Mes connaissances », un mot relié mène à l'article tant qu'il est en ligne")
    void knownSkillsLeadToArticles() {
        String article = draft(ArticleForms.minimal("Le gradient", cover, learning));
        String domain = harold.post("/api/domains", "domains", List.of(Map.of("name", text("Données", "Data")))).json().get(0).path("id").asString();
        harold.post("/api/skills", "domain", domain, "name", text("Descente", "Descent"), "projects", List.of(), "article", article);
        harold.post("/api/skills", "domain", domain, "name", text("Régression", "Regression"), "projects", List.of());
        assertThat(page("/fr/a-propos")).contains("<li>Descente</li>").doesNotContain("Un mot souligné");

        publish(article);
        assertThat(page("/fr/a-propos")).contains("<li><a href=\"/fr/blog/le-gradient\">Descente</a></li>", "<li>Régression</li>", "Un mot souligné mène à un article de mon blog.");
        assertThat(page("/en/about")).contains("<li><a href=\"/en/blog/le-gradient\">Descent</a></li>", "An underlined word leads to an article on my blog, in French.");
        harold.post("/api/articles/" + article + "/withdraw");
        assertThat(page("/fr/a-propos")).contains("<li>Descente</li>").doesNotContain("Un mot souligné");
        publish(article);
        assertThat(page("/fr/a-propos")).contains("<a href=\"/fr/blog/le-gradient\">Descente</a>");
    }

    @Test
    @DisplayName("SEC-13 : un brouillon, un article retiré et leurs images restent introuvables")
    void draftsStaySecret() {
        String id = draft(ArticleForms.minimal("Article secret", cover, learning));
        assertThat(visitor().get("/fr/blog/article-secret").status()).isEqualTo(404);
        assertThat(page("/fr/blog") + page("/fr")).doesNotContain("Article secret");

        String address = publish(id);
        String image = all(page("/fr" + address), "<img fetchpriority=\"high\"[^>]* src=\"([^\"]+)\"").getFirst();
        assertThat(visitor().get(image).status()).isEqualTo(200);
        harold.post("/api/articles/" + id + "/withdraw");
        for (String path : List.of("/fr" + address, "/en" + address, image)) {
            assertThat(visitor().get(path).status()).as(path).isEqualTo(404);
        }
        for (String language : List.of("fr", "en")) {
            assertThat(firefox().get("/" + language + "/apercu/articles/" + id).status()).isEqualTo(404);
            assertThat(visitor().get("/" + language + "/apercu/articles/" + id).status()).isEqualTo(404);
        }
    }

    @Test
    @DisplayName("SEC-07 : un piège écrit directement dans la base est nettoyé avant l'affichage")
    void trapsInTheDatabaseAreCleaned() {
        String address = publish(draft(ArticleForms.complete(cover, cover, learning)));
        String trap = "<script>alert(1)</script><img src=x onerror=alert(1)><a href=\\\"javascript:alert(1)\\\" onclick=\\\"alert(1)\\\">lien piégé</a>"
                + "<math><mi onclick=\\\"alert(1)\\\" href=\\\"javascript:alert(1)\\\">x</mi></math>";
        String blocks = """
                [{"kind":"PARAGRAPH","html":"%1$s"},{"kind":"HEADING","text":"%1$s"},{"kind":"SUBHEADING","text":"%1$s"},{"kind":"LIST","items":["%1$s"]},
                 {"kind":"QUOTE","html":"%1$s","author":"%1$s"},{"kind":"FORMULA","terms":[{"mathml":"%1$s","label":"%1$s"}],"spoken":"%1$s"},
                 {"kind":"CHART","title":"%1$s","marks":["%1$s"],"curves":[{"name":"%1$s","values":[1]}],"caption":"%1$s","spoken":"%1$s"},
                 {"kind":"TABLE","rows":[["%1$s"],["%1$s"]],"caption":"%1$s"},{"kind":"CODE","language":"%1$s","text":"%1$s"},{"kind":"TAKEAWAYS","items":["%1$s"]}]
                """.formatted(trap);
        database.sql("update article set published = jsonb_set(jsonb_set(published, '{blocks}', cast(:blocks as jsonb)), '{title}', to_jsonb(cast(:title as text)))")
                .param("blocks", blocks).param("title", trap).update();
        events.publishEvent(new SiteChanges.SiteChanged());

        for (String path : List.of("/fr" + address, "/en" + address, "/fr/blog", "/fr")) {
            // Un piège échappé se lit comme du texte : seules les balises comptent.
            Matcher tags = Pattern.compile("<[a-zA-Z][^>]*>").matcher(contentOf(page(path)));
            assertThat(tags.results().map(found -> found.group().replaceAll("\"[^\"]*\"", "\"\""))).as(path)
                    .noneMatch(tag -> tag.matches("(?is)<script.*|.*\\son\\w+\\s*=.*|<img src=x.*"));
            assertThat(contentOf(page(path))).doesNotContain("href=\"javascript:");
        }
        assertThat(page("/fr" + address)).contains("lien piégé");
    }

    @Test
    @DisplayName("A-06, R-19 : l'aperçu montre la dernière phrase écrite dans les deux langues, le site garde l'ancienne")
    void previewShowsTheDraft() {
        String id = draft(ArticleForms.minimal("Un article", cover, learning));
        String address = publish(id);
        Map<String, Object> changed = ArticleForms.minimal("Un article", cover, learning);
        changed.put("phrase", "Une phrase toute neuve.");
        harold.post("/api/articles/" + id, "version", harold.get("/api/articles/" + id).json().path("version").asInt(), "content", changed);

        for (String language : List.of("fr", "en")) {
            Answer preview = harold.get("/" + language + "/apercu/articles/" + id);
            assertThat(preview.status()).isEqualTo(200);
            assertThat(preview.body()).contains("<html lang=\"" + language + "\"", "Une phrase toute neuve.", "noindex").doesNotContain("canonical", "og:");
            assertThat(preview.header("Content-Security-Policy")).contains("frame-ancestors 'self'", "script-src 'self'").doesNotContain("unsafe");
            assertThat(harold.get(all(preview.body(), "<img fetchpriority=\"high\"[^>]* src=\"([^\"]+)\"").getFirst()).status()).isEqualTo(200);
        }
        assertThat(page("/fr" + address)).doesNotContain("toute neuve");
        assertThat(harold.get("/fr/apercu/articles/" + draft(Map.of())).status()).isEqualTo(200);
        assertThat(harold.get("/fr/apercu/articles/00000000-0000-0000-0000-000000000000").status()).isEqualTo(404);
    }

    @Test
    @DisplayName("R-22 : l'article a son image pour un lien partagé, un nouveau titre la refait, un retrait la supprime")
    void sharedImage() {
        String id = draft(ArticleForms.minimal("Un article", cover, learning));
        String address = publish(id);
        String first = shared(address);
        assertThat(visitor().get(first).status()).isEqualTo(200);
        harold.post("/api/articles/" + id, "version", harold.get("/api/articles/" + id).json().path("version").asInt(), "content",
                ArticleForms.minimal("Un titre refait", cover, learning));
        assertThat(publish(id)).isEqualTo(address);
        String second = shared(address);
        assertThat(second).isNotEqualTo(first);
        assertThat(visitor().get(first).status()).isEqualTo(404);
        harold.post("/api/articles/" + id + "/withdraw");
        assertThat(visitor().get(second).status()).isEqualTo(404);
    }

    private String shared(String address) {
        String french = all(page("/fr" + address), "og:image\" content=\"http://localhost:8080([^\"]+)\"").getFirst();
        assertThat(page("/en" + address)).contains(french);
        return french;
    }
}

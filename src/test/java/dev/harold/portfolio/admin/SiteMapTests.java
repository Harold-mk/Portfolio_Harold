package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.SiteChanges.SiteChanged;
import dev.harold.portfolio.core.media.TestFiles;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Le plan du site et robots.txt (Q-05), avec un projet et un article inventés. */
class SiteMapTests extends AdminTest {

    private static final Pattern ENTRY = Pattern.compile("<url><loc>http://localhost:8080([^<]+)</loc><lastmod>([^<]+)</lastmod></url>");

    private Browser harold;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
    }

    /** Chaque adresse citée, et la date de son dernier changement. */
    private Map<String, Instant> map() {
        var answer = visitor().get("/sitemap.xml");
        assertThat(answer.status()).isEqualTo(200);
        assertThat(answer.header("Content-Type")).startsWith("application/xml");
        var pages = new TreeMap<String, Instant>();
        ENTRY.matcher(answer.body()).results().forEach(entry -> pages.put(entry.group(1), Instant.parse(entry.group(2))));
        return pages;
    }

    private String project(String french, String english) {
        String category = harold.get("/api/categories").json().get(0).path("id").asString();
        var created = harold.post("/api/projects", "content", ProjectForms.minimal(french, english, "2026-10", category), "homePlace", 0);
        assertThat(created.status()).as(created.body()).isEqualTo(200);
        return created.json().path("id").asString();
    }

    private void change(String path) {
        var answer = harold.post(path, "version", harold.get(path.substring(0, path.lastIndexOf('/'))).json().path("version").asInt());
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
    }

    @Test
    @DisplayName("Q-05 : le plan cite les pages en ligne, et rien d'autre")
    void onlyWhatIsOnline() {
        assertThat(map().keySet()).containsExactlyInAnyOrder("/fr", "/en", "/fr/a-propos", "/en/about", "/fr/realisations", "/en/work", "/fr/blog", "/en/blog", "/fr/contact",
                "/en/contact", "/fr/mentions-legales", "/en/legal-notice", "/fr/politique-de-confidentialite", "/en/privacy-policy");
        String id = project("Essai", "Trial");
        assertThat(map()).as("un brouillon").hasSize(14);

        change("/api/projects/" + id + "/publish");
        assertThat(map()).hasSize(16).containsKeys("/fr/realisations/essai", "/en/work/trial");
        change("/api/projects/" + id + "/withdraw");
        assertThat(map()).as("un projet retiré").hasSize(14);
    }

    @Test
    @DisplayName("Q-05 : un article n'est cité que dans sa page française")
    void articlesAreFrench() {
        String tag = harold.get("/api/tags").json().get(0).path("id").asString();
        String cover = harold.upload("/api/images", "carte.png", TestFiles.image("png", 1200, 700)).json().path("id").asString();
        harold.post("/api/images/" + cover + "/description", "french", "Une carte inventée.", "english", "");
        var created = harold.post("/api/articles", "content", ArticleForms.minimal("Un essai", cover, tag));
        assertThat(created.status()).as(created.body()).isEqualTo(200);
        change("/api/articles/" + created.json().path("id").asString() + "/publish");
        assertThat(map()).hasSize(15).containsKey("/fr/blog/un-essai");
        assertThat(visitor().get("/en/blog/un-essai").status()).isEqualTo(200);
    }

    @Test
    @DisplayName("Q-05 : la date est celle du dernier changement de la page, et d'elle seule")
    void exactDates() {
        Instant first = clock.instant().truncatedTo(ChronoUnit.SECONDS);
        assertThat(map().values()).allSatisfy(date -> assertThat(date).isBetween(first.minus(Duration.ofMinutes(5)), first));

        clock.advance(Duration.ofMinutes(20));
        events.publishEvent(new SiteChanged());
        assertThat(map().values()).as("préparer les pages ne change pas leurs dates").allSatisfy(date -> assertThat(date).isBeforeOrEqualTo(first));

        String id = project("Essai", "Trial");
        change("/api/projects/" + id + "/publish");
        Instant published = clock.instant().truncatedTo(ChronoUnit.SECONDS);
        assertThat(map()).containsEntry("/fr/realisations/essai", published).containsEntry("/fr/realisations", published).containsEntry("/fr", published);
        assertThat(map().get("/fr/a-propos")).as("la page À propos n'a pas changé").isBeforeOrEqualTo(first);
    }

    @Test
    @DisplayName("Q-05 : robots.txt annonce le plan, sans citer l'administration")
    void robots() {
        var answer = visitor().get("/robots.txt");
        assertThat(answer.status()).isEqualTo(200);
        assertThat(answer.header("Content-Type")).startsWith("text/plain");
        assertThat(answer.body()).contains("User-agent: *", "Allow: /", "Sitemap: http://localhost:8080/sitemap.xml").doesNotContain("admin");
    }

    @Test
    @DisplayName("A-01 : l'adresse de l'administration n'a ni plan, ni robots.txt")
    void nothingForTheAdministration() {
        assertThat(harold.get("/sitemap.xml").status()).isEqualTo(404);
        assertThat(harold.get("/robots.txt").status()).isEqualTo(404);
    }
}

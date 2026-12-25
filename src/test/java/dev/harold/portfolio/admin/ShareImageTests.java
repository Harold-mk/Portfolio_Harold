package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.media.TestFiles;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** L'image qu'un réseau social montre sous un lien partagé (R-22). */
class ShareImageTests extends AdminTest {

    private static final Path FOLDER = Path.of(System.getProperty("test.files", "target/test-files"));
    private static final String SITE = "http://localhost:8080";

    private Browser harold;
    private String category;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        category = harold.get("/api/categories").json().get(0).path("id").asString();
    }

    private static String meta(String page, String property) {
        Matcher found = Pattern.compile("<meta (?:property|name)=\"" + property + "\" content=\"([^\"]*)\">").matcher(page);
        assertThat(found.find()).as(property).isTrue();
        return found.group(1);
    }

    /** L'adresse de l'image citée par une page, dans le site. */
    private String sharedBy(String path) {
        Answer page = visitor().get(path);
        assertThat(page.status()).as(path).isEqualTo(200);
        String image = meta(page.body(), "og:image");
        assertThat(image).startsWith(SITE + "/");
        return image.substring(SITE.length());
    }

    private HttpResponse<InputStream> download(String path) throws Exception {
        return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(), HttpResponse.BodyHandlers.ofInputStream());
    }

    private void expectImage(String path) throws Exception {
        HttpResponse<InputStream> image = download(path);
        assertThat(image.statusCode()).as(path).isEqualTo(200);
        assertThat(image.headers().firstValue("Content-Type")).contains("image/jpeg");
        BufferedImage read = ImageIO.read(image.body());
        assertThat(List.of(read.getWidth(), read.getHeight())).isEqualTo(List.of(1200, 630));
    }

    private String publish(Map<String, Object> content) {
        String id = harold.post("/api/projects", "content", content).json().path("id").asString();
        assertThat(harold.post("/api/projects/" + id + "/publish", "version", 1).status()).isEqualTo(200);
        return id;
    }

    private void change(String id, Map<String, Object> content) {
        int version = harold.get("/api/projects/" + id).json().path("version").asInt();
        Answer saved = harold.post("/api/projects/" + id, "version", version, "content", content, "homePlace", 0);
        Answer published = harold.post("/api/projects/" + id + "/publish", "version", saved.json().path("version").asInt());
        assertThat(published.status()).as(published.body()).isEqualTo(200);
    }

    private static List<String> drawn() throws IOException {
        try (var files = Files.list(FOLDER)) {
            return files.map(file -> file.getFileName().toString()).filter(name -> name.endsWith(".jpg")).toList();
        }
    }

    @ParameterizedTest
    @CsvSource({"/fr, fr_FR, Je suis Harold.", "/en, en_US, I’m Harold.", "/fr/a-propos, fr_FR, Je suis Harold.", "/en/work, en_US, I’m Harold.", "/fr/contact, fr_FR, Je suis Harold."})
    @DisplayName("R-22 : chaque page du site montre l'image du site, dans sa langue, avec ses dimensions")
    void siteImage(String path, String locale, String words) throws Exception {
        String page = visitor().get(path).body();
        assertThat(meta(page, "og:url")).isEqualTo(SITE + path);
        assertThat(meta(page, "og:type")).isEqualTo("website");
        assertThat(meta(page, "og:locale")).isEqualTo(locale);
        assertThat(page).contains("<title>" + meta(page, "og:title") + "</title>");
        assertThat(meta(page, "twitter:card")).isEqualTo("summary_large_image");
        assertThat(meta(page, "og:image:width")).isEqualTo("1200");
        assertThat(meta(page, "og:image:height")).isEqualTo("630");
        assertThat(meta(page, "og:image:alt")).startsWith(words);
        assertThat(sharedBy(path)).contains(path.startsWith("/fr") ? "site-fr" : "site-en");
        expectImage(sharedBy(path));
    }

    @Test
    @DisplayName("R-22 : la mise en ligne crée l'image dans chaque langue, un nouveau titre la refait, un retrait la supprime")
    void projectImage() throws Exception {
        Map<String, Object> content = ProjectForms.minimal("Prévision", "Forecast", "2026-10", category);
        String id = harold.post("/api/projects", "content", content).json().path("id").asString();
        // SEC-13 : un brouillon n'a pas d'image.
        assertThat(drawn()).isEmpty();

        assertThat(harold.post("/api/projects/" + id + "/publish", "version", 1).status()).isEqualTo(200);
        String french = sharedBy("/fr/realisations/prevision");
        String english = sharedBy("/en/work/forecast");
        assertThat(french).matches("/images/[0-9a-f]{32}\\.jpg").isNotEqualTo(english);
        expectImage(french);
        expectImage(english);
        assertThat(meta(visitor().get("/fr/realisations/prevision").body(), "og:image:alt")).isEqualTo("Prévision");
        assertThat(meta(visitor().get("/fr/realisations/prevision").body(), "og:description")).contains("Une phrase sur");

        // Une autre phrase ne change pas l'image. Un autre titre la refait.
        content.put("phrase", text("Autre phrase", "Another sentence"));
        change(id, content);
        assertThat(sharedBy("/fr/realisations/prevision")).isEqualTo(french);
        content.put("title", text("Prévision du trafic", "Forecast"));
        change(id, content);
        String renamed = sharedBy("/fr/realisations/prevision");
        assertThat(renamed).isNotEqualTo(french);
        expectImage(renamed);
        assertThat(download(french).statusCode()).isEqualTo(404);
        assertThat(sharedBy("/en/work/forecast")).isEqualTo(english);

        harold.post("/api/projects/" + id + "/withdraw");
        assertThat(download(renamed).statusCode()).isEqualTo(404);
        assertThat(drawn()).isEmpty();
    }

    @Test
    @DisplayName("R-22, choix 13 : un projet déjà en ligne reçoit l'image qui lui manque")
    void missingImageIsDrawnAgain() throws Exception {
        publish(ProjectForms.minimal("Ancien", "Old", "2026-10", category));
        String image = sharedBy("/fr/realisations/ancien");
        for (String name : drawn()) {
            Files.delete(FOLDER.resolve(name));
        }
        assertThat(download(image).statusCode()).isEqualTo(404);
        publish(ProjectForms.minimal("Nouveau", "New", "2026-11", category));
        assertThat(sharedBy("/fr/realisations/ancien")).isEqualTo(image);
        expectImage(image);
        assertThat(drawn()).hasSize(4);
    }

    @Test
    @DisplayName("R-22, choix 12 : si le dessin échoue, le projet est en ligne et son lien montre l'image du site")
    void failureKeepsTheProjectOnline() throws Exception {
        var added = harold.upload("/api/images", "essai.png", TestFiles.image("png", 1600, 1000)).json();
        String image = added.path("id").asString();
        harold.post("/api/images/" + image + "/description", "french", "Deux couleurs.", "english", "Two colours.");
        Map<String, Object> content = ProjectForms.minimal("Avec image", "With image", "2026-02", category);
        content.put("image", image);
        publish(content);
        expectImage(sharedBy("/fr/realisations/avec-image"));

        String file = added.path("picture").path("small").asString().replaceAll(".*/|-\\d+\\.webp", "");
        try (var files = Files.list(FOLDER)) {
            for (Path path : files.filter(found -> found.getFileName().toString().startsWith(file)).toList()) {
                Files.delete(path);
            }
        }
        content.put("title", text("Sans fichier", "Without a file"));
        content.put("month", "2026-03");
        publish(content);
        assertThat(sharedBy("/fr/realisations/sans-fichier")).contains("site-fr");
    }
}

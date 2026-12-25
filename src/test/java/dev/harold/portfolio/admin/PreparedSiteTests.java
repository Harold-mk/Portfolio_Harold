package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Les pages préparées à l'avance, sur le site entier (R-08). */
class PreparedSiteTests extends AdminTest {

    private Browser harold;

    @Autowired
    private PostgreSQLContainer postgres;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
    }

    private HttpResponse<String> visit(String path, String... headers) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).timeout(Duration.ofSeconds(5));
        if (headers.length > 0) {
            request.headers(headers);
        }
        return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("R-08 : la base est arrêtée, les pages s'affichent encore")
    void pagesOutliveTheDatabase() throws Exception {
        String category = harold.get("/api/categories").json().get(0).path("id").asString();
        Answer created = harold.post("/api/projects", "content", ProjectForms.minimal("Essai", "Trial", "2026-10", category), "homePlace", 0);
        assertThat(harold.post("/api/projects/" + created.json().path("id").asString() + "/publish", "version", 1).status()).isEqualTo(200);

        String container = postgres.getContainerId();
        postgres.getDockerClient().pauseContainerCmd(container).exec();
        try {
            for (String path : List.of("/fr", "/en", "/fr/a-propos", "/en/work", "/fr/realisations/essai", "/en/work/trial")) {
                assertThat(visit(path).statusCode()).as(path).isEqualTo(200);
            }
            assertThat(visit("/fr/realisations/inconnu").statusCode()).isEqualTo(404);
        } finally {
            postgres.getDockerClient().unpauseContainerCmd(container).exec();
        }
    }

    @Test
    @DisplayName("R-08 : une page déjà reçue et inchangée n'est pas envoyée une deuxième fois")
    void anUnchangedPageIsNotSentAgain() throws Exception {
        HttpResponse<String> first = visit("/fr");
        String mark = first.headers().firstValue("ETag").orElseThrow();
        assertThat(first.headers().firstValue("Cache-Control")).hasValue("no-cache");
        assertThat(first.headers().firstValue("Content-Type")).hasValue("text/html;charset=UTF-8");

        HttpResponse<String> second = visit("/fr", "If-None-Match", mark);
        assertThat(second.statusCode()).isEqualTo(304);
        assertThat(second.body()).isEmpty();

        assertThat(harold.post("/api/contact", "github", "https://github.com/exemple").status()).isIn(200, 204);
        HttpResponse<String> third = visit("/fr", "If-None-Match", mark);
        assertThat(third.statusCode()).isEqualTo(200);
        assertThat(third.body()).contains("https://github.com/exemple");
    }

    @Test
    @DisplayName("R-19, SEC-13 : un brouillon n'est dans aucune page préparée")
    void aDraftIsInNoPage() throws Exception {
        String category = harold.get("/api/categories").json().get(0).path("id").asString();
        harold.post("/api/projects", "content", ProjectForms.minimal("Projet secret", "Secret project", "2026-10", category), "homePlace", 1);
        for (String path : List.of("/fr", "/en", "/fr/a-propos", "/en/about", "/fr/realisations", "/en/work")) {
            assertThat(visit(path).body()).as(path).doesNotContain("secret", "Secret");
        }
        assertThat(visit("/fr/realisations/projet-secret").statusCode()).isEqualTo(404);
    }
}

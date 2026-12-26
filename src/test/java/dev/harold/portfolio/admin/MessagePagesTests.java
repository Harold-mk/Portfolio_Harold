package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.core.io.ClassPathResource;

/** La page introuvable et « Je reviens vite. », sur le site entier (SEC-13). */
class MessagePagesTests extends AdminTest {

    private static final String PAGE = "text/html,application/xhtml+xml,*/*;q=0.8";
    /** Ce que la page d'erreur de Spring Boot montrait. */
    private static final String[] TECHNICAL = {"Whitelabel", "status=", "(type=", "Caddy", "Exception", "jdbc:", "springframework"};

    private Answer visit(String path) {
        return visitor().get(path, "Accept", PAGE);
    }

    private static String file(String name) {
        try {
            return new ClassPathResource("/unavailable/" + name).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException missing) {
            throw new IllegalStateException(missing);
        }
    }

    @Test
    @DisplayName("SEC-13 : une adresse inventée, un brouillon et un contenu retiré montrent exactement la même page")
    void nothingTellsThemApart() {
        createAccount();
        Browser harold = signIn(firefox());
        String category = harold.get("/api/categories").json().get(0).path("id").asString();
        harold.post("/api/projects", "content", ProjectForms.minimal("Brouillon", "Draft", "2026-10", category), "homePlace", 0);
        String id = harold.post("/api/projects", "content", ProjectForms.minimal("Retiré", "Withdrawn", "2026-10", category), "homePlace", 0).json().path("id").asString();
        assertThat(harold.post("/api/projects/" + id + "/publish", "version", 1).status()).isEqualTo(200);
        assertThat(visit("/fr/realisations/retire").status()).isEqualTo(200);
        assertThat(harold.post("/api/projects/" + id + "/withdraw", "version", 2).status()).isEqualTo(200);

        Answer invented = visit("/fr/inconnue");
        assertThat(invented.status()).isEqualTo(404);
        assertThat(invented.body()).contains("<html lang=\"fr\"", "Cette page n’existe pas.", "Le lien est peut-être ancien, ou l’adresse contient une erreur.",
                "href=\"/fr\"", "href=\"/fr/realisations\"").doesNotContain("??").doesNotContain(TECHNICAL);
        for (String path : List.of("/fr/realisations/brouillon", "/fr/realisations/retire", "/fr/about", "/fr/blog/inconnu", "/fr/a/b/c/d")) {
            Answer answer = visit(path);
            assertThat(answer.status()).as(path).isEqualTo(404);
            assertThat(answer.body()).as(path).isEqualTo(invented.body());
        }
    }

    @ParameterizedTest(name = "{0}, avec un navigateur en « {1} »")
    @DisplayName("V-01, R-01 : la page introuvable suit la langue de l'adresse, puis celle du navigateur")
    @CsvSource({"/fr/inconnue, en, Cette page n’existe pas.", "/en/unknown, fr, This page doesn’t exist.",
            "/inconnue, fr, Cette page n’existe pas.", "/inconnue, de, This page doesn’t exist."})
    void followsTheAddress(String path, String language, String title) {
        var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://localhost:" + port + path)).header("Accept", PAGE).header("Accept-Language", language);
        try (var client = java.net.http.HttpClient.newHttpClient()) {
            assertThat(client.send(request.build(), java.net.http.HttpResponse.BodyHandlers.ofString()).body()).contains(title);
        } catch (IOException | InterruptedException failure) {
            throw new IllegalStateException(failure);
        }
    }

    @Test
    @DisplayName("Q-05 : une page de message n'est ni proposée à Google, ni gardée en mémoire")
    void isNotListed() {
        for (String path : List.of("/fr/inconnue", "/fr/panne")) {
            Answer answer = visit(path);
            assertThat(answer.body()).as(path).contains("<meta name=\"robots\" content=\"noindex").doesNotContain("canonical", "og:url", "hreflang=\"x-default\"");
            assertThat(answer.header("Cache-Control")).as(path).isEqualTo("no-store");
        }
    }

    @Test
    @DisplayName("SEC-13 : une panne du site montre « Je reviens vite. », sans aucun détail technique")
    void failureTellsNothing() {
        Answer french = visit("/fr/panne");
        assertThat(french.status()).isEqualTo(500);
        assertThat(french.body()).isEqualTo(file("fr.html")).contains("Je reviens vite.").doesNotContain(TECHNICAL);
        assertThat(visit("/en/failure").body()).isEqualTo(file("en.html")).contains("Back soon.").doesNotContain(TECHNICAL);
        // Un script reçoit quelques mots, sans la cause.
        assertThat(visitor().get("/fr/panne", "Accept", "application/json").body()).doesNotContain("jdbc:", "Exception", "trace");
    }

    @Test
    @DisplayName("Fiche 8 : tout ce que montre « Je reviens vite. » est dans son dossier, et arrive même dans l'administration")
    void needsNothingElse() {
        for (String page : List.of("fr.html", "en.html")) {
            var links = java.util.regex.Pattern.compile("(?:src|href)=\"([^\"]*)\"").matcher(file(page)).results().map(found -> found.group(1)).toList();
            assertThat(links).hasSizeGreaterThan(5).allMatch(link -> link.isEmpty() || link.equals("/fr") || link.equals("/en") || link.startsWith("/unavailable/"));
            for (String link : links.stream().filter(link -> link.startsWith("/unavailable/")).toList()) {
                assertThat(visitor().get(link).status()).as(link).isEqualTo(200);
                assertThat(visitor().get(link).header("Cache-Control")).as(link).isEqualTo("no-cache");
                assertThat(firefox().get(link).status()).as(link).isEqualTo(200);
            }
        }
    }

    @Test
    @DisplayName("SEC-13, A-01 : dans l'administration, la même phrase, sans lien vers le site public, avec ou sans session")
    void administrationHasItsOwn() {
        createAccount();
        Answer stranger = firefox().get("/inconnue", "Accept", PAGE);
        assertThat(stranger.status()).isEqualTo(404);
        assertThat(stranger.body()).contains("Cette page n’existe pas.", "href=\"/\"").doesNotContain("??", "/fr/", "Voir mes réalisations").doesNotContain(TECHNICAL);
        assertThat(signIn(firefox()).get("/inconnue", "Accept", PAGE).body()).isEqualTo(stranger.body());
    }
}

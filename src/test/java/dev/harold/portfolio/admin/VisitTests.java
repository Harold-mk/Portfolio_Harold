package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import dev.harold.portfolio.admin.Browser.Answer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Les visites transmises à Umami, et sa porte. Un petit serveur joue Umami ; le vrai est essayé avec les tests du navigateur. */
@ExtendWith(OutputCaptureExtension.class)
class VisitTests extends AdminTest {

    private static final String VISITOR = "203.0.113.77";
    private static final String BROWSER = "Mozilla/5.0 (X11; Linux x86_64) EssaiInvente/1.0";
    private static final BlockingQueue<JsonNode> RECEIVED = new LinkedBlockingQueue<>();
    private static final HttpServer UMAMI = start();
    private static volatile boolean broken;

    private final HttpClient client = HttpClient.newHttpClient();

    private static HttpServer start() {
        try {
            var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/send", exchange -> {
                byte[] body = exchange.getRequestBody().readAllBytes();
                if (!broken) {
                    RECEIVED.add(JsonMapper.shared().readTree(body));
                }
                byte[] answer = "{\"cache\":\"jeton-a-ne-pas-montrer\"}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(broken ? 500 : 200, answer.length);
                exchange.getResponseBody().write(answer);
                exchange.close();
            });
            server.start();
            return server;
        } catch (java.io.IOException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    @DynamicPropertySource
    static void umami(DynamicPropertyRegistry properties) {
        properties.add("visits.umami", () -> "http://127.0.0.1:" + UMAMI.getAddress().getPort());
        properties.add("admin.visits-address", () -> "http://mesures.localhost:8080");
    }

    @AfterAll
    static void stop() {
        UMAMI.stop(0);
    }

    @BeforeEach
    void empty() {
        broken = false;
        RECEIVED.clear();
    }

    private HttpResponse<String> send(String form, String... headers) throws Exception {
        String site = "http://localhost:" + port;
        var request = HttpRequest.newBuilder(URI.create(site + "/visits")).timeout(Duration.ofSeconds(5))
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .setHeader("Content-Type", "application/x-www-form-urlencoded").setHeader("User-Agent", BROWSER).setHeader("Origin", site)
                .setHeader("X-Forwarded-For", VISITOR);
        for (int i = 0; i < headers.length; i += 2) {
            request.setHeader(headers[i], headers[i + 1]);
        }
        HttpResponse<String> answer = client.send(request.build(), HttpResponse.BodyHandlers.ofString());
        // La réponse n'apprend jamais si la visite a compté, et ne montre rien d'Umami.
        assertThat(answer.statusCode()).isEqualTo(204);
        assertThat(answer.body()).isEmpty();
        assertThat(answer.headers().map().keySet()).doesNotContain("set-cookie");
        return answer;
    }

    private JsonNode received() throws InterruptedException {
        JsonNode visit = RECEIVED.poll(5, TimeUnit.SECONDS);
        assertThat(visit).as("une visite transmise").isNotNull();
        return visit.path("payload");
    }

    /** Rien n'est parti : une visite connue, envoyée ensuite, arrive la première. */
    private void nothingWasSent() throws Exception {
        send("page=/en/about");
        assertThat(received().path("url").asString()).isEqualTo("/en/about");
        assertThat(RECEIVED).isEmpty();
    }

    @Test
    @DisplayName("L-04, R-24 : une page vue part avec sa page, son origine et une adresse coupée, sans rien écrire au journal")
    void aVisit(CapturedOutput output) throws Exception {
        send("page=/fr/a-propos&from=www.linkedin.com");
        JsonNode visit = received();
        assertThat(visit.path("url").asString()).isEqualTo("/fr/a-propos");
        assertThat(visit.path("referrer").asString()).isEqualTo("https://www.linkedin.com/");
        assertThat(visit.path("ip").asString()).isEqualTo("203.0.113.0");
        assertThat(visit.toString()).doesNotContain(VISITOR, "EssaiInvente");
        assertThat(output.getAll()).doesNotContain(VISITOR, "EssaiInvente");
        assertThat(database.sql("select count(*) from journal").query(Integer.class).single()).isZero();
    }

    @Test
    @DisplayName("Fiche 8 : une page inventée, un autre site ou une demande sans origine ne comptent pas")
    void falseVisits() throws Exception {
        for (String page : List.of("/fr/inconnue", "not-found/fr", "/connexion", "", "/fr/", "https://exemple.fr/fr", "/fr/blog/brouillon")) {
            send("page=" + page);
        }
        send("from=exemple.fr");
        send("page=/fr", "Origin", "https://exemple.fr");
        send("page=/fr", "Origin", "null");
        nothingWasSent();
    }

    @Test
    @DisplayName("R-25 : un navigateur qui demande à ne pas être suivi n'est pas compté")
    void refusedByTheBrowser() throws Exception {
        send("page=/fr", "Sec-GPC", "1");
        send("page=/fr", "DNT", "1");
        nothingWasSent();
    }

    @Test
    @DisplayName("Fiche 8 : Umami en panne, le visiteur ne remarque rien, et la panne ne s'écrit qu'une fois")
    void umamiIsDown(CapturedOutput output) throws Exception {
        broken = true;
        for (int i = 0; i < 5; i++) {
            send("page=/fr");
        }
        org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(5)).until(() -> output.getAll().contains("Umami ne répond pas"));
        assertThat(visitor().get("/fr").status()).isEqualTo(200);
        broken = false;
        send("page=/fr");
        received();
        org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(5)).until(() -> output.getAll().contains("Umami répond de nouveau"));
        assertThat(output.getAll().split("Umami ne répond pas", -1)).hasSize(2);
        assertThat(output.getAll()).doesNotContain(VISITOR);
    }

    // ---------- la porte d'Umami ----------

    /** Ce que Caddy demande au site avant d'ouvrir une page d'Umami. */
    private HttpResponse<String> ask(String address, String cookie) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/visits-door")).GET().timeout(Duration.ofSeconds(5))
                .header("Accept", "text/html").header("X-Forwarded-Host", "mesures.localhost:8080").header("X-Forwarded-Uri", address);
        if (cookie != null) {
            request.header("Cookie", cookie);
        }
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    /** L'adresse d'entrée que donne « Ouvrir Umami », avec son passe. */
    private String pass(Browser harold) {
        Answer answer = harold.get("/visites");
        assertThat(answer.status()).isEqualTo(303);
        assertThat(answer.header("Cache-Control")).contains("no-store");
        assertThat(answer.header("Location")).startsWith("http://mesures.localhost:8080/entree?passe=");
        return answer.header("Location").substring("http://mesures.localhost:8080".length());
    }

    private String enter(Browser harold) throws Exception {
        HttpResponse<String> entrance = ask(pass(harold), null);
        assertThat(entrance.statusCode()).isEqualTo(303);
        assertThat(entrance.headers().firstValue("Location")).hasValue("/share/visites?locale=fr-FR");
        String cookie = entrance.headers().firstValue("Set-Cookie").orElseThrow();
        assertThat(cookie).contains("HttpOnly", "SameSite=Lax", "Path=/").doesNotContain("Max-Age", "Domain");
        return cookie.substring(0, cookie.indexOf(';'));
    }

    private void isClosed(String address, String cookie) throws Exception {
        HttpResponse<String> answer = ask(address, cookie);
        assertThat(answer.statusCode()).as(address).isEqualTo(404);
        assertThat(answer.body()).contains("Cette page n’existe pas.").doesNotContain("Umami", "passe");
        assertThat(answer.headers().firstValue("Set-Cookie")).isEmpty();
    }

    @Test
    @DisplayName("U-13, SEC-19 : un passe ouvre Umami une seule fois, pendant 30 secondes")
    void onePass() throws Exception {
        createAccount();
        Browser harold = signIn(firefox());
        String entrance = pass(harold);
        assertThat(ask(entrance, null).statusCode()).isEqualTo(303);
        isClosed(entrance, null);

        String cookie = enter(harold);
        assertThat(ask("/share/visites", cookie).statusCode()).isEqualTo(204);
        assertThat(ask("/api/websites/x/stats?startAt=1", cookie).statusCode()).isEqualTo(204);

        String late = pass(harold);
        clock.advance(VisitsDoor.PASS_VALID_FOR);
        isClosed(late, null);
    }

    @Test
    @DisplayName("SEC-19 : sans session, avec une adresse devinée ou des paramètres ajoutés, Umami reste fermé")
    void everythingElseIsRefused() throws Exception {
        assertThat(visitor().get("/visites").status()).isEqualTo(404);
        Browser stranger = firefox();
        assertThat(stranger.get("/visites").status()).isNotEqualTo(303);
        createAccount();
        String entrance = pass(signIn(firefox()));
        for (String address : List.of("/", "/share/visites", "/login", "/entree", "/entree?passe=", "/entree?passe=" + "a".repeat(43), entrance + "&x=1", "/x" + entrance,
                entrance.replace("?", "?x=1&"), entrance.replace("/entree", "/share/visites"))) {
            isClosed(address, null);
        }
        isClosed("/share/visites", "visits=" + "a".repeat(43));
        assertThat(ask(entrance, null).statusCode()).as("ces essais n'ont pas usé le passe").isEqualTo(303);
    }

    @Test
    @DisplayName("SEC-04, SEC-19 : se déconnecter ferme Umami, et le regarder ne prolonge pas la session")
    void closesWithTheSession() throws Exception {
        createAccount();
        Browser harold = signIn(firefox());
        String cookie = enter(harold);
        harold.post("/api/sign-out");
        isClosed("/share/visites", cookie);

        harold = signIn(firefox());
        cookie = enter(harold);
        for (int i = 0; i < 2; i++) {
            clock.advance(Duration.ofMinutes(14));
            assertThat(ask("/share/visites", cookie).statusCode()).isEqualTo(204);
        }
        clock.advance(Duration.ofMinutes(2));
        isClosed("/share/visites", cookie);
    }

    @Test
    @DisplayName("SEC-19 : à l'adresse d'Umami, ni le site ni l'administration ne répondent")
    void nothingElseAtThatAddress() throws Exception {
        for (String path : List.of("/fr", "/connexion", "/api/session", "/robots.txt", "/visites")) {
            var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).header("X-Forwarded-Host", "mesures.localhost:8080").build();
            assertThat(client.send(request, HttpResponse.BodyHandlers.ofString()).statusCode()).as(path).isEqualTo(404);
        }
        // Et la porte ne s'ouvre pas ailleurs.
        assertThat(visitor().get("/visits-door").status()).isEqualTo(404);
    }
}

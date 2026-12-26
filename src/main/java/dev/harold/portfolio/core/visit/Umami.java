package dev.harold.portfolio.core.visit;

import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Transmet une visite à Umami sans l'attendre. Sa réponse n'est jamais montrée : elle porte un jeton qu'un visiteur ne doit pas recevoir (SEC-19). */
@Component
class Umami {

    private static final Logger LOG = LoggerFactory.getLogger(Umami.class);
    /** Umami met quelques secondes à répondre à sa première visite. Personne n'attend cette réponse. */
    private static final Duration PATIENCE = Duration.ofSeconds(10);
    /** Au-delà, les visites sont perdues : Umami trop lent ne remplit pas la mémoire du site. */
    private static final int WAITING = 200;

    private final URI address;
    private final JsonMapper json;
    private final HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(PATIENCE).build();
    private final Semaphore room = new Semaphore(WAITING);
    private final AtomicBoolean silent = new AtomicBoolean();

    Umami(VisitProperties properties, JsonMapper json) {
        this.address = properties.umami().isEmpty() ? null : URI.create(properties.umami()).resolve("/api/send");
        this.json = json;
    }

    boolean isPresent() {
        return address != null;
    }

    void send(Map<String, Object> visit, String browser) {
        if (!room.tryAcquire()) {
            return;
        }
        HttpRequest request = HttpRequest.newBuilder(address)
                .timeout(PATIENCE)
                .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .header(HttpHeaders.USER_AGENT, browser)
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(visit)))
                .build();
        client.sendAsync(request, HttpResponse.BodyHandlers.discarding()).whenComplete((answer, failure) -> {
            room.release();
            follow(failure == null && answer.statusCode() == 200);
        });
    }

    /** Une panne s'écrit une fois, pas à chaque visite. Le journal ne dit rien du visiteur (R-24). */
    private void follow(boolean received) {
        if (silent.compareAndSet(received, !received)) {
            if (received) {
                LOG.info("Umami répond de nouveau : les visites sont comptées.");
            } else {
                LOG.warn("Umami ne répond pas ou refuse : les visites ne sont pas comptées.");
            }
        }
    }

    @PreDestroy
    void stop() {
        client.shutdownNow();
    }
}

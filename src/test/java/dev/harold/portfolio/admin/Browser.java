package dev.harold.portfolio.admin;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Un navigateur très simple : il garde les cookies et le jeton, et ne suit pas les redirections. */
final class Browser {

    static final String FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0";
    static final String CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

    private static final HttpClient CLIENT = HttpClient.newHttpClient();
    private static final JsonMapper JSON = new JsonMapper();

    record Answer(int status, String body, Map<String, List<String>> headers) {

        JsonNode json() {
            return JSON.readTree(body);
        }

        String problem() {
            return json().path("problem").asString("");
        }

        String header(String name) {
            return String.join(", ", headers.entrySet().stream()
                    .filter(header -> header.getKey().equalsIgnoreCase(name)).flatMap(header -> header.getValue().stream()).toList());
        }
    }

    final Map<String, String> cookies = new LinkedHashMap<>();
    String token;
    String userAgent;

    private final String address;
    private String visitor;

    Browser(String address, String userAgent) {
        this.address = address;
        this.userAgent = userAgent;
    }

    /** Comme Caddy, qui donne au site l'adresse du visiteur. */
    Browser from(String visitor) {
        this.visitor = visitor;
        return this;
    }

    Answer get(String path) {
        return send(request(path).GET());
    }

    Answer get(String path, String header, String value) {
        return send(request(path).GET().header(header, value));
    }

    /** @param fields noms et valeurs, l'un après l'autre */
    Answer post(String path, Object... fields) {
        var body = new LinkedHashMap<String, Object>();
        for (int i = 0; i < fields.length; i += 2) {
            body.put((String) fields[i], fields[i + 1]);
        }
        return send("POST", path, JSON.writeValueAsString(body));
    }

    /** Envoie un formulaire du site public. @param accept ce que le navigateur attend : une page, ou la réponse que lit le script */
    Answer submit(String path, String accept, Map<String, String> fields) {
        String body = fields.entrySet().stream()
                .map(field -> URLEncoder.encode(field.getKey(), StandardCharsets.UTF_8) + "=" + URLEncoder.encode(field.getValue(), StandardCharsets.UTF_8))
                .collect(Collectors.joining("&"));
        return send(request(path).POST(HttpRequest.BodyPublishers.ofString(body)).header("Accept", accept).header("Content-Type", "application/x-www-form-urlencoded"));
    }

    Answer send(String method, String path, String body) {
        var request = request(path).method(method, HttpRequest.BodyPublishers.ofString(body)).header("Content-Type", "application/json");
        if (token != null) {
            request.header("X-CSRF-TOKEN", token);
        }
        return send(request);
    }

    /** Envoie un fichier comme l'écran : son contenu seul, et son nom dans l'adresse. */
    Answer upload(String path, String name, byte[] content) {
        var request = request(path + "?name=" + URLEncoder.encode(name, StandardCharsets.UTF_8))
                .POST(HttpRequest.BodyPublishers.ofByteArray(content)).header("Content-Type", "application/octet-stream");
        if (token != null) {
            request.header("X-CSRF-TOKEN", token);
        }
        return send(request);
    }

    /** Lit l'état de la session, comme l'écran après chaque étape. */
    JsonNode session() {
        JsonNode session = get("/api/session").json();
        token = session.path("token").asString();
        return session;
    }

    String step() {
        return session().path("step").asString();
    }

    private HttpRequest.Builder request(String path) {
        var request = HttpRequest.newBuilder(URI.create(address + path)).header("User-Agent", userAgent);
        if (visitor != null) {
            request.header("X-Forwarded-For", visitor);
        }
        if (!cookies.isEmpty()) {
            request.header("Cookie", cookies.entrySet().stream().map(cookie -> cookie.getKey() + "=" + cookie.getValue()).collect(Collectors.joining("; ")));
        }
        return request;
    }

    private Answer send(HttpRequest.Builder request) {
        try {
            HttpResponse<String> response = CLIENT.send(request.build(), HttpResponse.BodyHandlers.ofString());
            for (String cookie : response.headers().allValues("Set-Cookie")) {
                String[] pair = cookie.split(";", 2)[0].split("=", 2);
                cookies.put(pair[0], pair[1]);
            }
            return new Answer(response.statusCode(), response.body(), response.headers().map());
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        } catch (InterruptedException interruption) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interruption);
        }
    }
}

package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

class ProtectionTests extends AdminTest {

    /** Ce qui s'ouvre sans session : la page de connexion, celle du lien, et ce qu'elles envoient. */
    private static final Set<String> OPEN = Set.of("GET /connexion", "GET /acces", "GET /api/session", "POST /api/sign-in/password", "POST /api/access-link");

    private record Address(String method, String path) {

        @Override
        public String toString() {
            return method + " " + path;
        }
    }

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping mapping;

    /** La liste vient du site lui-même : une nouvelle adresse est contrôlée sans qu'on y pense. */
    private List<Address> addresses() {
        List<Address> addresses = mapping.getHandlerMethods().entrySet().stream()
                .filter(entry -> entry.getValue().getBeanType().getPackageName().equals(AdminTest.class.getPackageName()))
                // La porte d'Umami a une autre adresse, et ses propres essais (VisitTests).
                .filter(entry -> !entry.getValue().getBeanType().equals(VisitsDoorController.class))
                .flatMap(entry -> entry.getKey().getMethodsCondition().getMethods().stream()
                        .flatMap(method -> entry.getKey().getPatternValues().stream().map(path -> new Address(method.name(), path))))
                .toList();
        assertThat(addresses).hasSizeGreaterThan(20);
        assertThat(addresses.stream().map(Address::toString)).containsAll(OPEN);
        return addresses;
    }

    private Answer call(Browser browser, Address address) {
        String path = address.path().replaceAll("\\{\\w+}", UUID.randomUUID().toString());
        return address.method().equals("GET") ? browser.get(path) : browser.send(address.method(), path, "{}");
    }

    @Test
    @DisplayName("SEC-09 : toutes les adresses de l'administration refusent sans session")
    void everyAddressNeedsASession() {
        Browser visitor = firefox();
        visitor.session();
        for (Address address : addresses()) {
            Answer answer = call(visitor, address);
            if (OPEN.contains(address.toString())) {
                assertThat(answer.status()).as(address.toString()).isIn(200, 422);
            } else if (address.path().startsWith("/api/")) {
                assertThat(answer.status()).as(address.toString()).isEqualTo(401);
                assertThat(answer.body()).isEqualTo("{\"problem\":\"SESSION\"}");
            } else if (address.path().contains("/apercu/")) {
                // SEC-13 : sans connexion, un aperçu n'existe pas.
                assertThat(answer.status()).as(address.toString()).isEqualTo(404);
            } else {
                assertThat(answer.status()).as(address.toString()).isEqualTo(302);
                assertThat(answer.header("Location")).endsWith("/connexion");
            }
        }
    }

    @Test
    @DisplayName("SEC-09 : toutes les actions refusent sans jeton, ou avec celui d'une autre session")
    void everyActionNeedsItsToken() {
        createAccount();
        Browser harold = signIn(firefox());
        Browser stranger = chrome();
        stranger.session();
        for (String token : new String[] {null, "un-jeton-invente", stranger.token}) {
            harold.token = token;
            for (Address address : addresses()) {
                if (!address.method().equals("GET")) {
                    Answer answer = call(harold, address);
                    assertThat(answer.status()).as(address.toString()).isEqualTo(403);
                    assertThat(answer.problem()).isEqualTo("TOKEN");
                }
            }
        }
        // Rien n'a bougé : la session est toujours ouverte.
        assertThat(harold.step()).isEqualTo("SIGNED_IN");
    }

    @Test
    @DisplayName("A-01 : l'adresse publique ne montre aucun écran de l'administration")
    void publicAddressHidesTheAdministration() {
        for (Address address : addresses()) {
            if (!address.path().equals("/")) {
                assertThat(call(visitor(), address).status()).as(address.toString()).isEqualTo(404);
            }
        }
        assertThat(visitor().get("/").body()).doesNotContain("Administration");
        assertThat(visitor().get("/assets/admin/admin.js").status()).isEqualTo(404);
    }

    @Test
    @DisplayName("A-01 : l'administration ne montre pas les pages publiques, et une adresse inconnue est introuvable")
    void administrationHasOnlyItsOwnPages() {
        createAccount();
        Browser harold = signIn(firefox());
        for (String path : new String[] {"/fr", "/en/about", "/inconnue", "/api/inconnue"}) {
            assertThat(firefox().get(path).status()).as(path).isIn(401, 404);
            assertThat(harold.get(path).status()).as(path).isEqualTo(404);
        }
    }

    @Test
    @DisplayName("A-01 : chaque réponse de l'administration demande à Google de l'ignorer")
    void administrationIsNeverIndexed() {
        for (String path : new String[] {"/", "/connexion", "/articles", "/api/session", "/inconnue", "/assets/css/tokens.css"}) {
            assertThat(firefox().get(path).header("X-Robots-Tag")).as(path).isEqualTo("noindex, nofollow");
        }
        assertThat(visitor().get("/fr").header("X-Robots-Tag")).isEmpty();
    }

    @ParameterizedTest
    @DisplayName("SEC-10 : le navigateur n'exécute que les fichiers du site, et ne l'affiche dans aucun cadre")
    @ValueSource(strings = {"127.0.0.1/connexion", "127.0.0.1/api/session", "127.0.0.1/inconnue", "localhost/fr", "localhost/", "localhost/inconnue"})
    void browserIsRestricted(String address) {
        int slash = address.indexOf('/');
        Answer answer = new Browser("http://" + address.substring(0, slash) + ":" + port, Browser.FIREFOX).get(address.substring(slash));
        assertThat(answer.header("Content-Security-Policy"))
                .contains("default-src 'none'", "script-src 'self'", "style-src 'self'", "frame-ancestors 'none'", "form-action 'self'", "base-uri 'none'")
                .doesNotContain("unsafe", "http:", "https:", "*");
        assertThat(answer.header("X-Frame-Options")).isEqualTo("DENY");
        assertThat(answer.header("X-Content-Type-Options")).isEqualTo("nosniff");
    }

    @Test
    @DisplayName("S-02, SEC-10 : le site public n'écrit aucun cookie")
    void publicSiteHasNoCookie() {
        for (String path : new String[] {"/", "/fr", "/en/contact", "/inconnue"}) {
            assertThat(visitor().get(path).header("Set-Cookie")).isEmpty();
        }
    }

    @ParameterizedTest
    @DisplayName("SEC-07, SEC-08 : un texte piégé reste du texte, dans chaque champ et chaque en-tête")
    @ValueSource(strings = {"' or '1'='1", "'; drop table administrator; --", "\" onfocus=alert(1) x=\"", "<script>alert(1)</script>", "${7*7}", "\\'; select 1; --"})
    void trapsStayText(String trap) {
        createAccount();
        String email = "x" + trap.replaceAll("[\\s@<>,;:\"()\\[\\]\\\\]", "") + "@example.com";

        Browser stranger = new Browser("http://127.0.0.1:" + port, trap);
        stranger.cookies.put("device", trap.replaceAll("[;\\s\",\\\\]", ""));
        stranger.session();
        assertThat(stranger.post("/api/sign-in/password", "email", trap, "password", trap).problem()).isEqualTo("CREDENTIALS");
        assertThat(stranger.post("/api/access-link", "token", trap).problem()).isEqualTo("LINK_EXPIRED");
        givePassword(stranger);
        assertThat(stranger.post("/api/sign-in/code", "code", trap).problem()).isEqualTo("WRONG_CODE");
        assertThat(stranger.post("/api/sign-in/code", "backupCode", trap).problem()).isEqualTo("WRONG_CODE");
        assertThat(database.sql("select count(*) from journal where device <> 'un navigateur inconnu sous un système inconnu'").query(Integer.class).single()).isZero();

        // Une phrase piégée est un bon mot de passe : elle est acceptée et ne casse rien.
        createAccount(firefox(), email, trap + " et une suite assez longue");
        assertThat(database.sql("select email from administrator").query(String.class).list()).containsExactly(email);
        Browser harold = firefox();
        harold.session();
        assertThat(harold.post("/api/sign-in/password", "email", email, "password", trap + " et une suite assez longue").status()).isEqualTo(204);
    }

    @Test
    @DisplayName("SEC-07 : un caractère que la base refuse n'arrive jamais jusqu'à elle, dans aucun champ")
    void aNullCharacterIsRefused() {
        createAccount();
        Browser harold = signIn(firefox());
        String category = harold.get("/api/categories").json().get(0).path("id").asString();
        Map<String, Object> project = ProjectForms.minimal("Essai\0", "Trial", "2026-10", category);

        assertThat(harold.post("/api/projects", "content", project, "homePlace", 0).status()).isEqualTo(400);
        assertThat(harold.post("/api/skills", "domain", UUID.randomUUID(), "name", Map.of("fr", "SQL", "en", "S\0QL"), "projects", List.of()).status()).isEqualTo(400);
        assertThat(harold.post("/api/contact", "github", "https://github.com/\0").status()).isEqualTo(400);
        // Le même signe, écrit en toutes lettres, est un texte comme un autre.
        assertThat(harold.post("/api/projects", "content", ProjectForms.minimal("\\u0000", "Trial", "2026-10", category), "homePlace", 0).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("SEC-13 : une erreur ne montre aucun détail technique")
    void errorsShowNoDetail() {
        Browser visitor = firefox();
        visitor.session();
        for (String body : new String[] {"{", "[]", "{\"email\":{\"a\":1}}"}) {
            Answer answer = visitor.send("POST", "/api/sign-in/password", body);
            assertThat(answer.status()).isEqualTo(400);
            assertThat(answer.body()).doesNotContain("Exception", "jackson", "dev.harold", "trace");
        }
    }
}

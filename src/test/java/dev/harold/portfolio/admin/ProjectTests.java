package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.media.TestFiles;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;

class ProjectTests extends AdminTest {

    private static final String FRENCH = "/fr/realisations/prevision-des-ventes";
    private static final String ENGLISH = "/en/work/sales-forecast";

    private Browser harold;
    private String learning;
    private String finance;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        database.sql("delete from journal").update();
        JsonNode categories = harold.get("/api/categories").json();
        learning = categories.get(0).path("id").asString();
        finance = categories.get(3).path("id").asString();
    }

    private String image(String name, boolean described) {
        String id = harold.upload("/api/images", name, TestFiles.image("png", 800, 500)).json().path("id").asString();
        if (described) {
            harold.post("/api/images/" + id + "/description", "french", "Le tableau de bord.", "english", "The dashboard.");
        }
        return id;
    }

    private Map<String, Object> complete() {
        return ProjectForms.complete(image("tableau.png", true), image("courbe.png", false), learning, finance);
    }

    private JsonNode create(Map<String, Object> content, int homePlace) {
        Answer answer = harold.post("/api/projects", "content", content, "homePlace", homePlace);
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json();
    }

    private Answer save(JsonNode project, Map<String, Object> content) {
        return save(project, content, project.path("homePlace").asInt());
    }

    private Answer save(JsonNode project, Map<String, Object> content, int homePlace) {
        return harold.post(address(project), "version", project.path("version").asInt(), "content", content, "homePlace", homePlace);
    }

    private Answer publish(JsonNode project) {
        return harold.post(address(project) + "/publish", "version", project.path("version").asInt());
    }

    /** Crée un projet et le met en ligne. */
    private JsonNode online(Map<String, Object> content, int homePlace) {
        Answer answer = publish(create(content, homePlace));
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json().path("project");
    }

    private JsonNode online(String french, String english, String month, int homePlace) {
        return online(ProjectForms.minimal(french, english, month, finance), homePlace);
    }

    private static String address(JsonNode project) {
        return "/api/projects/" + project.path("id").asString();
    }

    private Map<String, Integer> home() {
        var places = new LinkedHashMap<String, Integer>();
        harold.get("/api/projects").json().forEach(row -> places.put(row.path("title").asString(), row.path("homePlace").asInt()));
        return places;
    }

    private static List<String> missing(Answer refusal) {
        assertThat(refusal.status()).isEqualTo(422);
        assertThat(refusal.problem()).isEqualTo("INCOMPLETE");
        var fields = new ArrayList<String>();
        refusal.json().path("fields").forEach(field -> fields.add(field.path("field").asString() + " " + field.path("language").asString()));
        return fields;
    }

    private static List<String> all(String page, String pattern) {
        Matcher matcher = Pattern.compile(pattern, Pattern.DOTALL).matcher(page);
        var found = new ArrayList<String>();
        while (matcher.find()) {
            found.add(matcher.group(1));
        }
        return found;
    }

    @Test
    @DisplayName("A-06, SEC-13 : un brouillon est gardé, et reste introuvable sur le site avec ses images")
    void draftsAreHidden() {
        JsonNode project = create(complete(), 0);
        assertThat(project.path("status").asString()).isEqualTo("DRAFT");
        assertThat(project.path("addresses").path("french").asString()).isEqualTo(FRENCH);
        assertThat(harold.get(address(project)).json().path("content").path("steps").get(1).path("formula").asString()).isEqualTo("y = f(x) + ε");

        assertThat(visitor().get(FRENCH).status()).isEqualTo(404);
        assertThat(visitor().get(ENGLISH).status()).isEqualTo(404);
        harold.get("/api/images").json().forEach(image ->
                assertThat(visitor().get(image.path("picture").path("small").asString().replace("/api/images/files/", "/images/")).status()).isEqualTo(404));
        assertThat(journal()).isEmpty();
    }

    @Test
    @DisplayName("A-06, R-19 : l'aperçu montre la dernière phrase écrite, le site garde l'ancienne jusqu'à « Mettre à jour »")
    void siteKeepsTheOldVersion() {
        Map<String, Object> content = complete();
        JsonNode project = online(content, 0);
        assertThat(visitor().get(FRENCH).body()).contains("Une solution.");

        content.put("solution", text("Une phrase toute neuve.", "A brand new sentence."));
        JsonNode changed = save(project, content).json();
        assertThat(changed.path("status").asString()).isEqualTo("CHANGED");
        String id = project.path("id").asString();
        assertThat(harold.get("/fr/apercu/projets/" + id).body()).contains("Une phrase toute neuve.").doesNotContain("Une solution.");
        assertThat(harold.get("/en/apercu/projets/" + id).body()).contains("A brand new sentence.", "<html lang=\"en\"");
        assertThat(visitor().get(FRENCH).body()).contains("Une solution.").doesNotContain("toute neuve");

        assertThat(publish(changed).json().path("project").path("status").asString()).isEqualTo("ONLINE");
        assertThat(visitor().get(FRENCH).body()).contains("Une phrase toute neuve.");
        assertThat(visitor().get(ENGLISH).body()).contains("A brand new sentence.");
        assertThat(journal()).containsExactly("CONTENT_PUBLISHED", "CONTENT_UPDATED");
        assertThat(database.sql("select distinct subject from journal").query(String.class).list()).containsExactly("Prévision des ventes");
    }

    @Test
    @DisplayName("A-06, SEC-10, SEC-13 : l'aperçu ne s'affiche que dans l'administration, et reste introuvable sans connexion")
    void previewIsPrivate() {
        String id = create(complete(), 0).path("id").asString();
        Answer preview = harold.get("/fr/apercu/projets/" + id);
        assertThat(preview.status()).isEqualTo(200);
        assertThat(preview.header("Content-Security-Policy")).contains("frame-ancestors 'self'", "default-src 'none'", "script-src 'self'").doesNotContain("unsafe", "frame-src");
        assertThat(preview.header("X-Frame-Options")).isEqualTo("SAMEORIGIN");
        assertThat(preview.header("Cache-Control")).contains("no-store");
        assertThat(preview.body()).contains("noindex").doesNotContain("rel=\"alternate\"");
        // Les images d'un brouillon viennent de l'administration.
        assertThat(all(preview.body(), "src=\"(/[a-z/]*images/[^\"]+)\"")).isNotEmpty().allSatisfy(source -> assertThat(harold.get(source).status()).isEqualTo(200));

        Answer editor = harold.get("/projets/" + id);
        assertThat(editor.header("Content-Security-Policy")).contains("frame-ancestors 'none'", "frame-src 'self'");
        assertThat(editor.header("X-Frame-Options")).isEqualTo("DENY");

        assertThat(firefox().get("/fr/apercu/projets/" + id).status()).isEqualTo(404);
        assertThat(visitor().get("/fr/apercu/projets/" + id).status()).isEqualTo(404);
        assertThat(harold.get("/fr/apercu/projets/00000000-0000-0000-0000-000000000000").status()).isEqualTo(404);
    }

    @Test
    @DisplayName("A-06 : dans l'aperçu, un texte non traduit reste en français, souligné")
    void previewUnderlinesMissingTranslations() {
        Map<String, Object> content = ProjectForms.minimal("Mon projet", "", "2026-10", finance);
        String id = create(content, 0).path("id").asString();
        assertThat(harold.get("/en/apercu/projets/" + id).body()).contains("<span class=\"absent\" lang=\"fr\">Mon projet</span>", "A problem.");
        assertThat(harold.get("/fr/apercu/projets/" + id).body()).doesNotContain("absent\"");
        // Un projet vide s'ouvre aussi.
        String empty = create(Map.of(), 0).path("id").asString();
        assertThat(harold.get("/fr/apercu/projets/" + empty).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("P-06, U-05 : la fiche complète, dans les deux langues")
    void completePage() {
        online("Carnet d'ordres", "Order book", "2025-01", 0);
        online(complete(), 0);
        String french = visitor().get(FRENCH).body();
        assertThat(french).contains("Prévision des ventes", "Machine Learning, Finance", "Octobre 2026", "6 semaines", "En équipe de 3", "Le modèle",
                "Python, PostgreSQL", "href=\"https://example.com/demo\"", "href=\"https://github.com/example/ventes\"", "Voir la démo", "Code sur GitHub",
                "Le problème", "La méthode", "La solution", "En images", "<span>mal prévues</span>", "Un autre paragraphe\u00a0?", "Nettoyer", "y = f(x) + ε",
                "12\u00a0%", "d’erreur en moins", "La courbe.", "alt=\"Une courbe qui monte.\"", "alt=\"Le tableau de bord.\"", "Projet suivant", "d’ordres",
                "href=\"/fr/realisations/carnet-d-ordres\"", "href=\"" + ENGLISH + "\" hreflang=\"en\"").doesNotContain("??", "[[");
        assertThat(visitor().get(ENGLISH).body()).contains("Sales forecast", "Machine learning, Finance", "October 2026", "In a team of 3", "The problem",
                "<span>badly forecast</span>", "alt=\"The dashboard.\"", "Next project", "href=\"/en/work/order-book\"", "href=\"" + FRENCH + "\" hreflang=\"fr\"")
                .doesNotContain("??", "class=\"absent\"");
        // SEC-10 : aucun style n'est écrit dans la page.
        assertThat(french).doesNotContain("style=\"");
        List<String> images = all(french, "src=\"(/images/[^\"]+)\"");
        assertThat(images).hasSize(2).allSatisfy(source -> {
            Answer image = visitor().get(source);
            assertThat(image.status()).isEqualTo(200);
            assertThat(image.header("Content-Type")).isEqualTo("image/webp");
        });
    }

    @Test
    @DisplayName("P-06 : un bloc vide ne s'affiche pas")
    void emptyBlocksAreAbsent() {
        online("Projet nu", "Bare project", "2026-02", 0);
        assertThat(visitor().get("/fr/realisations/projet-nu").body()).contains("Projet nu", "Février 2026", "Un problème.", "Une solution.")
                .doesNotContain("Durée", "Rôle", "Technologies", "Voir la démo", "Code sur GitHub", "La méthode", "En images", "Projet suivant", "<img", "<dialog", "chiffres");
    }

    @Test
    @DisplayName("Q-05 : la fiche a son titre, sa description, et cite ses deux adresses et l'adresse principale")
    void pagesAreReadyForGoogle() {
        online(complete(), 0);
        online("Projet nu", "Bare project", "2026-02", 0);
        var descriptions = new ArrayList<String>();
        for (String path : new String[] {FRENCH, ENGLISH, "/fr/realisations/projet-nu", "/en/work/bare-project"}) {
            String page = visitor().get(path).body();
            descriptions.addAll(all(page, "<meta name=\"description\" content=\"([^\"]+)\""));
            List<String> cited = all(page, "<link rel=\"alternate\" hreflang=\"(?:fr|en|x-default)\" href=\"http://localhost:8080([^\"]+)\"");
            assertThat(cited).hasSize(3).contains(path, "/").allSatisfy(address -> assertThat(visitor().get(address).status()).isEqualTo(200));
        }
        assertThat(descriptions).hasSize(4).doesNotHaveDuplicates().contains("A sentence about “Sales forecast”.");
        assertThat(all(visitor().get(ENGLISH).body(), "<title>([^<]+)</title>")).containsExactly("Sales forecast · Harold");
    }

    @Test
    @DisplayName("R-06 : chaque texte retiré tour à tour empêche la mise en ligne, et le bon champ est nommé")
    void everyTextIsRequired() {
        Map<String, Object> content = complete();
        JsonNode project = create(content, 0);
        assertThat(publish(project).status()).isEqualTo(200);
        project = harold.get(address(project)).json();

        for (String field : List.of("title", "phrase", "duration", "role", "part", "problem", "solution")) {
            @SuppressWarnings("unchecked")
            var whole = (Map<String, Object>) content.get(field);
            project = refuses(project, with(content, field, text((String) whole.get("fr"), " ")), field + " ENGLISH");
            project = refuses(project, with(content, field, text("", (String) whole.get("en"))), field + " FRENCH");
        }
        for (var list : Map.of("steps", List.of("title", "text"), "measures", List.of("value", "label"), "views", List.of("caption", "description")).entrySet()) {
            for (String field : list.getValue()) {
                @SuppressWarnings("unchecked")
                var first = new LinkedHashMap<>(((List<Map<String, Object>>) content.get(list.getKey())).getFirst());
                first.put(field, text("En français seulement", ""));
                project = refuses(project, with(content, list.getKey(), List.of(first)), list.getKey() + ".0." + field + " ENGLISH");
            }
        }
        project = refuses(project, with(content, "categories", List.of()), "categories FRENCH");
        project = refuses(project, with(content, "month", ""), "month FRENCH");
        // Choix 9 : l'image principale prend sa description dans Médias.
        project = refuses(project, with(content, "image", image("sans-description.png", false)), "image FRENCH");
        // Un texte facultatif, vide dans les deux langues, ne bloque rien.
        project = save(project, with(content, "duration", text("", ""))).json();
        assertThat(publish(project).status()).isEqualTo(200);
        // Le site n'a jamais changé pendant les refus.
        assertThat(visitor().get(FRENCH).body()).contains("Prévision des ventes").doesNotContain("En français seulement");
    }

    private static Map<String, Object> with(Map<String, Object> content, String field, Object value) {
        var changed = new LinkedHashMap<>(content);
        changed.put(field, value);
        return changed;
    }

    private JsonNode refuses(JsonNode project, Map<String, Object> content, String field) {
        JsonNode saved = save(project, content).json();
        assertThat(missing(publish(saved))).containsExactly(field);
        return saved;
    }

    @ParameterizedTest
    @DisplayName("Choix 10, SEC-07 : un lien qui ne commence pas par https:// ne va jamais en ligne")
    @ValueSource(strings = {"javascript:alert(1)", "http://example.com", "https:alert(1)", "//example.com", "data:text/html,x", "https://harold:secret@example.com", "https://exa mple.com"})
    void unsafeLinksAreRefused(String link) {
        Map<String, Object> content = ProjectForms.minimal("Projet", "Project", "2026-10", finance);
        content.put("demo", link);
        content.put("code", link);
        JsonNode project = create(content, 0);
        assertThat(missing(publish(project))).containsExactly("demo FRENCH", "code FRENCH");
        assertThat(harold.get("/fr/apercu/projets/" + project.path("id").asString()).body()).doesNotContain("Voir la démo", "Code sur GitHub");
        content.put("demo", "https://");
        content.put("code", "");
        assertThat(publish(save(project, content).json()).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("V-13, V-07 : un projet retiré redevient un brouillon, un projet supprimé disparaît, et leurs adresses sont introuvables")
    void withdrawalAndDeletion() {
        JsonNode project = online(complete(), 1);
        String image = all(visitor().get(FRENCH).body(), "src=\"(/images/[^\"]+)\"").getFirst();
        JsonNode withdrawn = harold.post(address(project) + "/withdraw").json();
        assertThat(withdrawn.path("status").asString()).isEqualTo("DRAFT");
        assertThat(withdrawn.path("homePlace").asInt()).isZero();
        assertThat(withdrawn.path("content").path("title").path("en").asString()).isEqualTo("Sales forecast");
        for (String path : List.of(FRENCH, ENGLISH, image)) {
            assertThat(visitor().get(path).status()).as(path).isEqualTo(404);
        }

        // Choix 4 : son adresse lui reste s'il revient, même avec un autre titre.
        Map<String, Object> renamed = with(complete(), "title", text("Un autre titre", "Another title"));
        assertThat(publish(save(withdrawn, renamed).json()).status()).isEqualTo(200);
        assertThat(visitor().get(FRENCH).body()).contains("Un autre titre");

        assertThat(harold.post(address(project) + "/delete").status()).isEqualTo(204);
        assertThat(visitor().get(FRENCH).status()).isEqualTo(404);
        assertThat(harold.get(address(project)).status()).isEqualTo(404);
        assertThat(harold.get("/api/projects").json()).isEmpty();
        assertThat(harold.get("/api/images").json()).isNotEmpty();
        assertThat(journal()).containsExactly("CONTENT_PUBLISHED", "CONTENT_WITHDRAWN", "CONTENT_PUBLISHED", "CONTENT_DELETED");
    }

    @Test
    @DisplayName("Choix 2 : l'adresse vient du titre, ne change plus, et deux titres identiques en donnent deux")
    void addressesAreStable() {
        JsonNode first = online("L'Œuvre « à finir » n° 3 !", "The work", "2026-10", 0);
        assertThat(first.path("addresses").path("french").asString()).isEqualTo("/fr/realisations/l-oeuvre-a-finir-n-3");
        JsonNode second = online("L'œuvre à finir, n° 3", "The work", "2026-09", 0);
        assertThat(second.path("addresses").path("french").asString()).isEqualTo("/fr/realisations/l-oeuvre-a-finir-n-3-2");
        assertThat(second.path("addresses").path("english").asString()).isEqualTo("/en/work/the-work-2");
        assertThat(online("???", "!!!", "2026-08", 0).path("addresses").path("french").asString()).isEqualTo("/fr/realisations/projet");
        assertThat(online("mot ".repeat(60), "word ".repeat(60), "2026-08", 0).path("addresses").path("french").asString()).hasSizeLessThan(110).endsWith("-mot");
    }

    @Test
    @DisplayName("Choix 3, V-10 : la place sur l'accueil prend effet avec la publication, et le quatrième projet la quitte")
    void homePlaces() {
        online("Un", "One", "2026-01", 1);
        online("Deux", "Two", "2026-02", 2);
        online("Trois", "Three", "2026-03", 3);
        JsonNode four = create(ProjectForms.minimal("Quatre", "Four", "2026-04", finance), 1);
        assertThat(home()).containsEntry("Un", 1).containsEntry("Quatre", 0);

        Answer publication = publish(four);
        assertThat(publication.json().path("leftHome").asString()).isEqualTo("Trois");
        assertThat(home()).containsExactly(Map.entry("Quatre", 1), Map.entry("Trois", 0), Map.entry("Deux", 3), Map.entry("Un", 2));

        // Un simple déplacement ne fait sortir personne.
        JsonNode moved = save(publication.json().path("project"), ProjectForms.minimal("Quatre", "Four", "2026-04", finance), 3).json();
        assertThat(moved.path("status").asString()).isEqualTo("CHANGED");
        assertThat(publish(moved).json().path("leftHome").isNull()).isTrue();
        assertThat(home()).containsEntry("Un", 1).containsEntry("Deux", 2).containsEntry("Quatre", 3);
    }

    @Test
    @DisplayName("U-05 : « Projet suivant » suit l'ordre de Réalisations, puis revient au premier")
    void nextProjectLoops() {
        online("Ancien", "Old", "2024-05", 0);
        online("Récent", "Recent", "2026-05", 0);
        online("Milieu", "Middle", "2025-05", 0);
        String next = "<nav class=\"suivant\".*?href=\"([^\"]+)\"";
        assertThat(all(visitor().get("/fr/realisations/recent").body(), next)).containsExactly("/fr/realisations/milieu");
        assertThat(all(visitor().get("/fr/realisations/milieu").body(), next)).containsExactly("/fr/realisations/ancien");
        assertThat(all(visitor().get("/fr/realisations/ancien").body(), next)).containsExactly("/fr/realisations/recent");
        // Sans image, le dessin de sa catégorie.
        assertThat(visitor().get("/fr/realisations/ancien").body()).contains(".svg#finance");
    }

    @Test
    @DisplayName("Choix 6 : un projet changé sur un autre appareil n'est pas écrasé sans une réponse de Harold")
    void twoDevices() {
        Map<String, Object> content = ProjectForms.minimal("Projet", "Project", "2026-10", finance);
        JsonNode onComputer = create(content, 0);
        clock.advance(Duration.ofMinutes(5));
        save(onComputer, with(content, "technologies", "Écrit au téléphone"));

        Answer refusal = save(onComputer, with(content, "technologies", "Écrit à l'ordinateur"));
        assertThat(refusal.status()).isEqualTo(409);
        assertThat(refusal.problem()).isEqualTo("CHANGED_ELSEWHERE");
        assertThat(refusal.json().path("changedAt").asString()).isEqualTo(clock.instant().toString());
        assertThat(publish(onComputer).status()).isEqualTo(409);
        assertThat(harold.get(address(onComputer)).json().path("content").path("technologies").asString()).isEqualTo("Écrit au téléphone");

        Answer forced = harold.post(address(onComputer), "version", 1, "content", with(content, "technologies", "Écrit à l'ordinateur"), "force", true);
        assertThat(forced.json().path("content").path("technologies").asString()).isEqualTo("Écrit à l'ordinateur");
    }

    @Test
    @DisplayName("U-11 : l'image d'un projet ne se supprime pas, et le projet est nommé")
    void usedImagesStay() {
        String used = image("tableau.png", true);
        create(ProjectForms.complete(used, used, finance), 0);
        Answer refusal = harold.post("/api/images/" + used + "/delete");
        assertThat(refusal.problem()).isEqualTo("USED");
        assertThat(refusal.json().path("uses").get(0).asString()).isEqualTo("Prévision des ventes");
        assertThat(refusal.json().path("uses")).hasSize(1);
        assertThat(harold.get("/api/images").json().get(0).path("uses").get(0).asString()).isEqualTo("Prévision des ventes");
    }

    @Test
    @DisplayName("R-18, V-12 : la seule catégorie d'un projet ne se supprime pas, et les projets concernés sont nommés")
    void onlyCategoryStays() {
        online(ProjectForms.minimal("Seul", "Alone", "2026-10", finance), 0);
        online(ProjectForms.minimal("Deux catégories", "Two categories", "2026-09", learning, finance), 0);
        List<Map<String, Object>> categories = categories();
        List<Map<String, Object>> withoutFinance = categories.subList(0, 3);

        Answer refusal = harold.post("/api/categories", "categories", withoutFinance);
        assertThat(refusal.status()).isEqualTo(422);
        assertThat(refusal.problem()).isEqualTo("ONLY_CATEGORY");
        assertThat(refusal.json().path("uses")).hasSize(1);
        assertThat(refusal.json().path("uses").get(0).asString()).isEqualTo("Seul");
        assertThat(categories()).hasSize(4);

        // Sans ce projet, elle part aussi des autres, en ligne comme en brouillon.
        harold.post("/api/projects/" + harold.get("/api/projects").json().get(0).path("id").asString() + "/delete");
        assertThat(harold.post("/api/categories", "categories", withoutFinance).status()).isEqualTo(200);
        assertThat(all(visitor().get("/fr/realisations/deux-categories").body(), "class=\"fiche-categories\">([^<]*)<")).containsExactly("Machine Learning");
        assertThat(journal()).endsWith("CONTENT_DELETED", "SETTINGS_CHANGED");
    }

    @Test
    @DisplayName("R-18 : une catégorie a son nom dans les deux langues, son dessin, sa formule et son rang")
    void categoriesChange() {
        List<Map<String, Object>> categories = categories();
        categories.addFirst(Map.of("name", text("Statistiques", "Statistics"), "formula", "x̄ ± 1,96 σ", "drawing", "PLAIN"));
        JsonNode changed = harold.post("/api/categories", "categories", categories).json();
        assertThat(changed).hasSize(5);
        assertThat(changed.get(0).path("name").path("en").asString()).isEqualTo("Statistics");
        assertThat(changed.get(0).path("drawing").asString()).isEqualTo("PLAIN");
        assertThat(harold.get("/api/categories").json()).isEqualTo(changed);

        categories.addFirst(Map.of("name", text("Sans anglais", "")));
        assertThat(harold.post("/api/categories", "categories", categories).problem()).isEqualTo("NAME_MISSING");
        assertThat(harold.post("/api/categories", "categories", List.of()).problem()).isEqualTo("NAME_MISSING");
        assertThat(harold.get("/api/categories").json()).hasSize(5);
    }

    private List<Map<String, Object>> categories() {
        var categories = new ArrayList<Map<String, Object>>();
        harold.get("/api/categories").json().forEach(category -> categories.add(new LinkedHashMap<>(Map.of(
                "id", category.path("id").asString(), "drawing", category.path("drawing").asString(), "formula", category.path("formula").asString(),
                "name", text(category.path("name").path("fr").asString(), category.path("name").path("en").asString())))));
        return categories;
    }

    @ParameterizedTest
    @DisplayName("SEC-07, SEC-08 : un texte piégé reste du texte dans chaque champ, dans l'aperçu et sur le site")
    @ValueSource(strings = {"<script>alert(1)</script>", "\" onerror=\"alert(1)", "'; drop table project; --", "[[<img src=x onerror=alert(1)>]]", "${7*7} [[${7*7}]] #{site.owner}", "</title><script>alert(1)</script>"})
    void trapsStayText(String trap) {
        String image = image("tableau.png", false);
        harold.post("/api/images/" + image + "/description", "french", trap, "english", trap);
        Map<String, Object> both = text(trap, trap);
        Map<String, Object> content = ProjectForms.complete(image, image, learning);
        for (String field : List.of("title", "phrase", "duration", "role", "part", "problem", "solution")) {
            content.put(field, both);
        }
        content.put("technologies", trap);
        content.put("steps", List.of(Map.of("title", both, "text", both, "formula", trap)));
        content.put("measures", List.of(Map.of("value", both, "label", both)));
        content.put("views", List.of(Map.of("image", image, "caption", both, "description", both)));
        List<Map<String, Object>> categories = categories();
        categories.getFirst().put("name", both);
        harold.post("/api/categories", "categories", categories);

        JsonNode project = online(content, 1);
        for (Answer answer : List.of(visitor().get(project.path("addresses").path("french").asString()),
                visitor().get(project.path("addresses").path("english").asString()), harold.get("/fr/apercu/projets/" + project.path("id").asString()))) {
            assertThat(answer.status()).isEqualTo(200);
            assertThat(answer.body()).doesNotContain("<script>", "\" onerror", "<img src=x", ">49<", "49 ");
        }
        assertThat(harold.get("/api/projects").json()).hasSize(1);
    }

    @Test
    @DisplayName("SEC-13 : un contenu illisible ou trop long est refusé, sans détail technique")
    void brokenContentIsRefused() {
        for (String body : new String[] {"{\"content\":{\"title\":\"texte\"}}", "{\"content\":{\"image\":\"../../secret\"}}", "{\"content\":{\"steps\":{}}}"}) {
            Answer answer = harold.send("POST", "/api/projects", body);
            assertThat(answer.status()).as(body).isEqualTo(400);
            assertThat(answer.body()).doesNotContain("Exception", "jackson", "dev.harold", "trace");
        }
        assertThat(harold.post("/api/projects", "content", Map.of("technologies", "x".repeat(200_001))).problem()).isEqualTo("TOO_LONG");
        assertThat(create(Map.of("image", "00000000-0000-0000-0000-000000000000", "categories", List.of("00000000-0000-0000-0000-000000000000")), 9)
                .path("content").path("categories")).isEmpty();
    }

    @Test
    @DisplayName("A-03, R-06 : la liste montre les brouillons d'abord, et l'éditeur sait ce qui manque")
    void draftsComeFirst() {
        online("Récent", "Recent", "2026-11", 0);
        online("Ancien", "Old", "2026-01", 0);
        Map<String, Object> draft = ProjectForms.minimal("Brouillon", "", "2025-01", finance);
        JsonNode created = create(draft, 0);
        assertThat(home().keySet()).containsExactly("Brouillon", "Récent", "Ancien");
        assertThat(created.path("missing").size()).isEqualTo(1);
        assertThat(created.path("missing").get(0).path("field").asString()).isEqualTo("title");
        assertThat(created.path("missing").get(0).path("language").asString()).isEqualTo("ENGLISH");
    }
}

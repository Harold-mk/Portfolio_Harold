package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class ProfileTests extends AdminTest {

    private Browser harold;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        database.sql("delete from journal").update();
    }

    private Answer saveDomains(Object... domains) {
        return harold.post("/api/domains", "domains", List.of(domains));
    }

    private static Map<String, Object> domain(String id, String french, String english) {
        var domain = new LinkedHashMap<String, Object>();
        domain.put("id", id);
        domain.put("name", text(french, english));
        return domain;
    }

    /** Deux domaines inventés, par leur identifiant. */
    private List<String> twoDomains() {
        JsonNode saved = saveDomains(domain(null, "Données", "Data"), domain(null, "Logiciel", "Software")).json();
        return List.of(saved.get(0).path("id").asString(), saved.get(1).path("id").asString());
    }

    private JsonNode addSkill(String domain, String french, String english, Integer place, String... projects) {
        Answer answer = harold.post("/api/skills", "domain", domain, "name", text(french, english), "projects", List.of(projects), "place", place);
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json();
    }

    private List<String> skillNames(int domain) {
        var names = new ArrayList<String>();
        harold.get("/api/domains").json().get(domain).path("skills").forEach(skill -> names.add(skill.path("name").path("fr").asString()));
        return names;
    }

    private String projectOnline() {
        String category = harold.get("/api/categories").json().get(0).path("id").asString();
        JsonNode project = harold.post("/api/projects", "content", ProjectForms.minimal("Essai", "Trial", "2026-10", category), "homePlace", 0).json();
        String id = project.path("id").asString();
        assertThat(harold.post("/api/projects/" + id + "/publish", "version", project.path("version").asInt()).status()).isEqualTo(200);
        return id;
    }

    private static Map<String, Object> internship() {
        var milestone = new LinkedHashMap<String, Object>();
        milestone.put("kind", "INTERNSHIP");
        milestone.put("title", text("Stage en données", "Data internship"));
        milestone.put("description", text("Un tableau de bord.", "A dashboard."));
        milestone.put("organisation", "Atelier Nord");
        milestone.put("city", "");
        milestone.put("start", "2026-05");
        milestone.put("end", "2026-08");
        milestone.put("online", true);
        return milestone;
    }

    private static Map<String, Object> with(Map<String, Object> milestone, String field, Object value) {
        var changed = new LinkedHashMap<>(milestone);
        changed.put(field, value);
        return changed;
    }

    private Answer save(String id, Map<String, Object> milestone) {
        Object[] fields = milestone.entrySet().stream().flatMap(entry -> java.util.stream.Stream.of(entry.getKey(), entry.getValue())).toArray();
        return harold.post(id == null ? "/api/milestones" : "/api/milestones/" + id, fields);
    }

    private static String missing(Answer refusal) {
        assertThat(refusal.status()).isEqualTo(422);
        assertThat(refusal.problem()).isEqualTo("INCOMPLETE");
        assertThat(refusal.json().path("fields").size()).isEqualTo(1);
        JsonNode field = refusal.json().path("fields").get(0);
        return field.path("field").asString() + " " + field.path("language").asString();
    }

    private List<String> milestones() {
        var titles = new ArrayList<String>();
        harold.get("/api/milestones").json().forEach(row -> titles.add(row.path("title").path("fr").asString()));
        return titles;
    }

    @Test
    @DisplayName("R-21 : le retrait d'un projet change le groupe de sa compétence, et son retour le rend")
    void aSkillFollowsItsProject() {
        String domain = twoDomains().getFirst();
        String project = projectOnline();
        assertThat(addSkill(domain, "Python", "Python", null, project).get(0).path("skills").get(0).path("used").asBoolean()).isTrue();
        addSkill(domain, "Statistiques", "Statistics", null);

        JsonNode withdrawn = harold.post("/api/projects/" + project + "/withdraw").json();
        JsonNode skill = harold.get("/api/domains").json().get(0).path("skills").get(0);
        assertThat(skill.path("used").asBoolean()).isFalse();
        assertThat(skill.path("projects").get(0).asString()).isEqualTo(project);

        harold.post("/api/projects/" + project + "/publish", "version", withdrawn.path("version").asInt());
        assertThat(harold.get("/api/domains").json().get(0).path("skills").get(0).path("used").asBoolean()).isTrue();

        // Le projet supprimé emporte le lien, jamais la compétence.
        harold.post("/api/projects/" + project + "/delete");
        assertThat(harold.get("/api/domains").json().get(0).path("skills").get(0).path("projects").size()).isZero();
        assertThat(skillNames(0)).containsExactly("Python", "Statistiques");
    }

    @Test
    @DisplayName("R-21, A-03 : une compétence change de place et de domaine, et laisse sa ligne dans le journal")
    void skillsMove() {
        List<String> domains = twoDomains();
        addSkill(domains.get(0), "Python", "Python", null);
        addSkill(domains.get(0), "SQL", "SQL", null);
        JsonNode added = addSkill(domains.get(0), "Régression", "Regression", 0);
        assertThat(skillNames(0)).containsExactly("Régression", "Python", "SQL");

        String regression = added.get(0).path("skills").get(0).path("id").asString();
        harold.post("/api/skills/" + regression, "domain", domains.get(0), "name", text("Régression", "Regression"), "projects", List.of(), "place", 1);
        assertThat(skillNames(0)).containsExactly("Python", "Régression", "SQL");
        harold.post("/api/skills/" + regression, "domain", domains.get(1), "name", text("Régression", "Regression"), "projects", List.of(), "place", 7);
        assertThat(skillNames(0)).containsExactly("Python", "SQL");
        assertThat(skillNames(1)).containsExactly("Régression");

        assertThat(harold.post("/api/skills/" + regression + "/delete").status()).isEqualTo(204);
        assertThat(skillNames(1)).isEmpty();
        assertThat(journal()).startsWith("SETTINGS_CHANGED", "CONTENT_PUBLISHED").endsWith("CONTENT_UPDATED", "CONTENT_DELETED");
    }

    @Test
    @DisplayName("R-06 : une compétence ou un domaine sans anglais est refusé")
    void namesNeedBothLanguages() {
        String domain = twoDomains().getFirst();
        assertThat(missing(harold.post("/api/skills", "domain", domain, "name", text("Python", " ")))).isEqualTo("name ENGLISH");
        assertThat(missing(harold.post("/api/skills", "domain", domain, "name", text("", "Python")))).isEqualTo("name FRENCH");
        assertThat(harold.post("/api/skills", "domain", "00000000-0000-0000-0000-000000000000", "name", text("Python", "Python")).status()).isEqualTo(404);
        assertThat(saveDomains(domain(null, "Données", "")).problem()).isEqualTo("NAME_MISSING");
    }

    @Test
    @DisplayName("A-03 : un domaine se renomme et se déplace. Il ne se supprime pas tant qu'il contient une compétence")
    void domains() {
        List<String> ids = twoDomains();
        addSkill(ids.get(1), "Java", "Java", null);
        Answer refused = saveDomains(domain(ids.get(0), "Données", "Data"));
        assertThat(refused.problem()).isEqualTo("DOMAIN_IN_USE");
        assertThat(refused.json().path("uses").get(0).asString()).isEqualTo("Java");

        JsonNode saved = saveDomains(domain(ids.get(1), "Développement", "Development"), domain(null, "Finance", "Finance")).json();
        assertThat(saved.size()).isEqualTo(2);
        assertThat(saved.get(0).path("name").path("fr").asString()).isEqualTo("Développement");
        assertThat(saved.get(0).path("skills").get(0).path("name").path("fr").asString()).isEqualTo("Java");
    }

    @Test
    @DisplayName("V-11 : une expérience ne va en ligne qu'avec ses deux langues, son organisme et son début")
    void milestonesNeedBothLanguages() {
        assertThat(missing(save(null, with(internship(), "title", text("Stage", ""))))).isEqualTo("title ENGLISH");
        assertThat(missing(save(null, with(internship(), "title", text("", "Internship"))))).isEqualTo("title FRENCH");
        assertThat(missing(save(null, with(internship(), "description", text("Un tableau.", " "))))).isEqualTo("description ENGLISH");
        assertThat(missing(save(null, with(internship(), "organisation", "")))).isEqualTo("organisation FRENCH");
        assertThat(missing(save(null, with(internship(), "start", "2026-13")))).isEqualTo("start FRENCH");
        assertThat(save(null, with(internship(), "end", "2026-04")).problem()).isEqualTo("END_BEFORE_START");
        assertThat(milestones()).isEmpty();

        // Un brouillon demande seulement un titre.
        assertThat(missing(save(null, Map.of("kind", "EDUCATION", "online", false)))).isEqualTo("title FRENCH");
        assertThat(save(null, Map.of("kind", "EDUCATION", "title", text("Licence", ""), "online", false)).status()).isEqualTo(200);
        assertThat(journal()).isEmpty();
    }

    @Test
    @DisplayName("V-07, V-13, SEC-29 : une expérience se publie, change, se retire puis se supprime")
    void milestonesLiveAndLeave() {
        String id = save(null, with(internship(), "online", false)).json().path("id").asString();
        assertThat(save(id, internship()).json().path("online").asBoolean()).isTrue();
        assertThat(save(id, with(internship(), "city", "Lille")).json().path("city").asString()).isEqualTo("Lille");
        assertThat(harold.post("/api/milestones/" + id + "/withdraw").status()).isEqualTo(204);
        JsonNode withdrawn = harold.get("/api/milestones").json().get(0);
        assertThat(withdrawn.path("online").asBoolean()).isFalse();
        assertThat(withdrawn.path("city").asString()).isEqualTo("Lille");
        assertThat(harold.post("/api/milestones/" + id + "/delete").status()).isEqualTo(204);
        assertThat(milestones()).isEmpty();
        assertThat(harold.post("/api/milestones/" + id + "/delete").status()).isEqualTo(404);
        assertThat(journal()).containsExactly("CONTENT_PUBLISHED", "CONTENT_UPDATED", "CONTENT_WITHDRAWN", "CONTENT_DELETED");
    }

    @Test
    @DisplayName("A-03 : le parcours va du plus récent au plus ancien, et un hackathon n'a qu'un mois")
    void milestonesAreSorted() {
        save(null, with(with(internship(), "title", text("Ancien", "Old")), "start", "2025-06"));
        save(null, with(with(internship(), "title", text("Récent", "Recent")), "start", "2026-06"));
        save(null, with(with(with(internship(), "title", text("Milieu", "Middle")), "start", "2025-11"), "kind", "HACKATHON"));
        save(null, Map.of("kind", "INTERNSHIP", "title", text("Sans date", ""), "online", false));
        assertThat(milestones()).containsExactly("Sans date", "Récent", "Milieu", "Ancien");
        assertThat(harold.get("/api/milestones").json().get(2).path("end").asString()).isEmpty();
    }
}

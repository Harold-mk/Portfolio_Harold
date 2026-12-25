package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ProjectForms.text;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.page.EditablePage;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** À propos et Réalisations, avec des contenus inventés (P-03 à P-05, P-07, P-08). */
class CareerPagesTests extends AdminTest {

    private static final String TRAP = "<script>alert(1)</script><img src=x onerror=alert(1)>";

    private Browser harold;
    private List<String> categories;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        categories = new ArrayList<>();
        harold.get("/api/categories").json().forEach(category -> categories.add(category.path("id").asString()));
    }

    private String about() {
        return visitor().get("/fr/a-propos").body();
    }

    private String work() {
        return visitor().get("/fr/realisations").body();
    }

    /** Des textes inventés pour tous les champs d'une page. */
    private static Map<String, Object> texts(EditablePage page) {
        var texts = new LinkedHashMap<String, Object>();
        page.fields().forEach(field -> texts.put(field, text("Texte de " + field, "Text of " + field)));
        return texts;
    }

    private void write(EditablePage page, Map<String, Object> texts, boolean searchShown) {
        int version = harold.get("/api/pages/" + page).json().path("version").asInt();
        texts.put("google.description", text("Description " + page, "Description of " + page));
        Answer saved = harold.post("/api/pages/" + page, "version", version, "content", Map.of("texts", texts, "searchShown", searchShown));
        Answer answer = harold.post("/api/pages/" + page + "/publish", "version", saved.json().path("version").asInt());
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
    }

    private String project(String name, String month, String... of) {
        String id = harold.post("/api/projects", "content", ProjectForms.minimal(name, name + " EN", month, of)).json().path("id").asString();
        assertThat(harold.post("/api/projects/" + id + "/publish", "version", 1).status()).isEqualTo(200);
        return id;
    }

    private String milestone(String kind, String title, String start, String end, boolean online) {
        Answer answer = harold.post("/api/milestones", "kind", kind, "title", text(title, title + " EN"), "description", text("Détail de " + title + ".", "Detail of " + title + "."),
                "organisation", "Organisme de " + title, "city", "Ville", "start", start, "end", end, "online", online);
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json().path("id").asString();
    }

    private void skill(String domain, String name, String... projects) {
        assertThat(harold.post("/api/skills", "domain", domain, "name", text(name, name + " EN"), "projects", List.of(projects)).status()).isEqualTo(200);
    }

    private String domain(int place, String... names) {
        harold.post("/api/domains", "domains", java.util.Arrays.stream(names).map(name -> Map.of("name", text(name, name + " EN"))).toList());
        return harold.get("/api/domains").json().get(place).path("id").asString();
    }

    @Test
    @DisplayName("P-03, U-03 : chaque texte saisi se lit dans À propos, dans l'ordre et dans les deux langues")
    void aboutTexts() {
        Map<String, Object> texts = texts(EditablePage.ABOUT);
        texts.put("story.text", text("Un premier paragraphe.\n\nUn second paragraphe.", "A first paragraph.\n\nA second paragraph."));
        write(EditablePage.ABOUT, texts, true);
        Map<String, Object> home = texts(EditablePage.HOME);
        home.put("goal.text", text("Mon but [[inventé]]. Et la suite.", "My [[invented]] goal. And the rest."));
        write(EditablePage.HOME, home, true);

        assertThat(about()).containsSubsequence("Texte de top.title</h1>", "Texte de top.phrase", "Mon histoire", "<p>Un premier paragraphe.</p>", "<p>Un second paragraphe.</p>",
                "Ce à quoi je tiens</h2>", "Rigueur</dt>", "Texte de values.rigour", "Exigence</dt>", "Texte de values.excellence", "Transmission</dt>",
                "Texte de values.sharing", "Curiosité</dt>", "Texte de values.curiosity", "Mon projet</h2>", "Mon but ", "inventé</span></mark>", "<i>", "Et la suite.",
                "Stage</dt>", "Texte de search.internship.value", "Texte de search.internship.detail", "Alternance</dt>", "Texte de search.apprenticeship.value",
                "Secteurs</dt>", "Texte de search.sectors.value", "Texte de search.sectors.detail");
        assertThat(visitor().get("/en/about").body()).containsSubsequence("Text of top.title</h1>", "My story", "<p>A second paragraph.</p>", "What I stand for</h2>", "Rigor</dt>",
                "High standards</dt>", "Sharing</dt>", "Curiosity</dt>", "My goal</h2>", "Internship</dt>", "Apprenticeship</dt>", "Industries</dt>").doesNotContain("Texte de");
    }

    @Test
    @DisplayName("Fiche 4, choix 10 : masquer la recherche retire la note des expériences et le bloc d'À propos")
    void hiddenSearch() {
        write(EditablePage.ABOUT, texts(EditablePage.ABOUT), true);
        milestone("INTERNSHIP", "Stage", "2026-05", "2026-08", true);
        write(EditablePage.HOME, texts(EditablePage.HOME), true);
        assertThat(work()).containsSubsequence("Mes expériences</h2>", "href=\"/fr/contact\"", "Texte de search.internship.detail", "ici, votre entreprise\u00a0?", "Mai à août 2026");
        write(EditablePage.HOME, texts(EditablePage.HOME), false);
        assertThat(work()).contains("Mes expériences").doesNotContain("votre entreprise", "Texte de search");
        assertThat(about()).contains("Mon projet").doesNotContain("Texte de search", "Alternance");
    }

    @Test
    @DisplayName("A-03 : une ligne vide de « Ma recherche » ne paraît pas")
    void emptySearchLine() {
        Map<String, Object> texts = texts(EditablePage.ABOUT);
        texts.put("search.sectors.value", text("", ""));
        texts.put("search.apprenticeship.detail", text("", ""));
        write(EditablePage.ABOUT, texts, true);
        assertThat(about()).contains("Stage</dt>", "Alternance</dt>").doesNotContain("Secteurs", "Texte de search.sectors.detail");
    }

    @Test
    @DisplayName("P-03 : les formations vont du présent vers le passé, et un brouillon n'apparaît pas")
    void education() {
        milestone("EDUCATION", "Premier diplôme", "2021-09", "2022-06", true);
        milestone("EDUCATION", "Quatrième année", "2025-09", "", true);
        milestone("EDUCATION", "Une année", "2020-01", "2020-06", true);
        milestone("EDUCATION", "Brouillon", "2024-09", "", false);
        milestone("INTERNSHIP", "Stage", "2026-05", "2026-08", true);
        assertThat(about()).containsSubsequence("Ma formation</h2>", "En cours", "j’en suis ici", "Organisme de Quatrième année</h3>", "Quatrième année, Ville. Détail de Quatrième année.",
                "2021 à 2022", "Premier diplôme</h3>", "Organisme de Premier diplôme, Ville. Détail de Premier diplôme.", "2020<", "Une année</h3>")
                .doesNotContain("Brouillon", "Stage</h3>");
        assertThat(visitor().get("/en/about").body()).containsSubsequence("Education</h2>", "Ongoing", "I am here", "2021 to 2022", "Premier diplôme EN</h3>");
    }

    @Test
    @DisplayName("P-08, R-21 : chaque compétence mène à ses projets en ligne, et un groupe vide ne s'affiche pas")
    void skills() {
        String one = project("Projet un", "2026-01", categories.getFirst());
        String two = project("Projet deux", "2026-02", categories.getFirst());
        String first = domain(0, "Premier", "Second", "Vide");
        String second = harold.get("/api/domains").json().get(1).path("id").asString();
        skill(first, "Prouvée", one, two);
        skill(second, "Connue");
        String page = about();
        assertThat(page).containsSubsequence("Mes compétences</h2>", "Premier</h3>", "Dans mes projets</h4>", "Prouvée", "href=\"/fr/realisations/projet-deux\"",
                "href=\"/fr/realisations/projet-un\"", "Second</h3>", "Mes connaissances</h4>", "Connue").doesNotContain("Vide</h3>");
        assertThat(page.split("Dans mes projets")).hasSize(2);
        assertThat(page.split("Mes connaissances")).hasSize(2);

        // R-21 : sans projet en ligne, elle change de groupe.
        harold.post("/api/projects/" + one + "/withdraw");
        assertThat(about()).contains("Dans mes projets").doesNotContain("Projet un");
        harold.post("/api/projects/" + two + "/withdraw");
        assertThat(about()).containsSubsequence("Mes connaissances</h4>", "Prouvée").doesNotContain("Dans mes projets", "Projet deux");
    }

    @Test
    @DisplayName("P-04, P-05, U-04 : chaque projet en ligne a sa carte, du plus récent au plus ancien")
    void cards() {
        project("Ancien", "2025-01", categories.getFirst());
        project("Récent", "2026-11", categories.getFirst(), categories.get(1));
        harold.post("/api/projects", "content", ProjectForms.minimal("Brouillon", "Draft", "2026-12", categories.getFirst()));
        assertThat(work()).containsSubsequence("Mes projets</h2>", "href=\"/fr/realisations/recent\"", "covers", "Machine Learning, Intelligence artificielle", "novembre 2026",
                "Récent</h3>", "Une phrase sur «\u00a0Récent\u00a0».", "href=\"/fr/realisations/ancien\"", "Ancien</h3>").doesNotContain("Brouillon");
        assertThat(visitor().get("/en/work").body()).containsSubsequence("My projects</h2>", "Machine learning, Artificial intelligence", "November 2026", "Récent EN</h3>");
    }

    @Test
    @DisplayName("P-07 : une catégorie sans projet en ligne n'a pas de filtre")
    void filters() {
        project("Reste", "2026-01", categories.getFirst());
        String leaving = project("Part", "2026-02", categories.get(3));
        assertThat(work()).containsSubsequence("aria-label=\"Filtrer les projets par catégorie\"", "Tous les projets", "data-filter=\"" + categories.getFirst() + "\"",
                "data-filter=\"" + categories.get(3) + "\"", "data-formula=\"max(S − K, 0)\"").doesNotContain("data-filter=\"" + categories.get(1));
        harold.post("/api/projects/" + leaving + "/withdraw");
        assertThat(work()).contains("data-filter=\"" + categories.getFirst()).doesNotContain("data-filter=\"" + categories.get(3));
    }

    @ParameterizedTest(name = "{0} de {1} à {2}")
    @CsvSource({"INTERNSHIP, 2026-05, 2026-08, Mai à août 2026, 4 mois, May to August 2026, 4 months",
            "INTERNSHIP, 2025-11, 2026-01, Novembre 2025 à janvier 2026, 3 mois, November 2025 to January 2026, 3 months",
            "INTERNSHIP, 2026-05, 2026-05, Mai 2026, 1 mois, May 2026, 1 month",
            "INTERNSHIP, 2026-05, '', Depuis mai 2026, , Since May 2026, ",
            "HACKATHON, 2026-03, '', Mars 2026, , March 2026, "})
    @DisplayName("Fiche 4, choix 11 : la durée compte le premier et le dernier mois, et une expérience en cours n'en a pas")
    void experiences(String kind, String start, String end, String french, String frenchLength, String english, String englishLength) {
        milestone(kind, "Une expérience", start, end, true);
        String page = work();
        assertThat(page).containsSubsequence("Mes expériences</h2>", french, "Une expérience</h3>", "Organisme de Une expérience, Ville", "Détail de Une expérience.");
        String translated = visitor().get("/en/work").body();
        assertThat(translated).containsSubsequence("Experience</h2>", english, "Une expérience EN</h3>");
        if (frenchLength == null) {
            assertThat(page + translated).doesNotContain("Δt");
        } else {
            assertThat(page).contains("Δt = " + frenchLength + "<");
            assertThat(translated).contains("Δt = " + englishLength + "<");
        }
    }

    @Test
    @DisplayName("Fiche 4, choix 6 : un bloc sans contenu ne s'affiche pas")
    void emptyBlocksAreHidden() {
        assertThat(about()).doesNotContain("Mon histoire", "Ma formation", "Ce à quoi je tiens", "Mes compétences", "Mon projet", "Télécharger mon CV");
        assertThat(work()).doesNotContain("Mes projets", "Mes expériences", "votre entreprise");
        write(EditablePage.HOME, texts(EditablePage.HOME), true);
        assertThat(work()).doesNotContain("Mes expériences", "votre entreprise");
    }

    @Test
    @DisplayName("SEC-07 : un texte piégé s'affiche comme du texte, dans chaque champ des deux pages")
    void trappedTexts() {
        for (EditablePage page : List.of(EditablePage.HOME, EditablePage.ABOUT, EditablePage.WORK)) {
            Map<String, Object> texts = texts(page);
            texts.replaceAll((field, text) -> text(field + TRAP, field + TRAP));
            write(page, texts, true);
        }
        String project = project(TRAP, "2026-01", categories.getFirst());
        String domain = domain(0, TRAP);
        skill(domain, TRAP, project);
        skill(domain, "Autre " + TRAP);
        milestone("EDUCATION", TRAP, "2025-09", "", true);
        milestone("INTERNSHIP", TRAP, "2026-05", "2026-08", true);
        for (String path : List.of("/fr/a-propos", "/en/about", "/fr/realisations", "/en/work")) {
            String page = visitor().get(path).body();
            assertThat(page).as(path).doesNotContain("<script>alert", "<img src=x").contains("&lt;script&gt;");
            EditablePage written = path.endsWith("about") || path.endsWith("a-propos") ? EditablePage.ABOUT : EditablePage.WORK;
            written.fields().stream().filter(field -> !field.equals(EditablePage.GOOGLE_DESCRIPTION))
                    .forEach(field -> assertThat(page).as(path + " " + field).contains(field + "&lt;script&gt;"));
        }
    }
}

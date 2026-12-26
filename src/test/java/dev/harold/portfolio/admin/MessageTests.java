package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ContactForms.JSON;
import static dev.harold.portfolio.admin.ContactForms.filled;
import static dev.harold.portfolio.admin.ContactForms.subjects;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.message.ContactDesk;
import dev.harold.portfolio.core.message.ContactDesk.Outcome;
import dev.harold.portfolio.core.message.ContactForm;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

/** La rubrique Messages (A-09, U-12) et les objets du formulaire (R-02). */
class MessageTests extends AdminTest {

    @Autowired
    ContactDesk desk;

    private Browser harold;
    private int connections;

    @BeforeEach
    void open() {
        createAccount();
        harold = signIn(firefox());
        database.sql("delete from journal").update();
    }

    /** Un message arrivé par le vrai formulaire, chaque fois d'une autre connexion. */
    private String receive(String name, String message) {
        String subject = database.sql("select cast(id as text) from message_subject where position = 1").query(String.class).single();
        String mark = desk.newMark();
        clock.advance(Duration.ofSeconds(3));
        connections++;
        var form = new ContactForm(name, "personne" + connections + "@example.com", "", subject, "", message);
        assertThat(desk.receive(new ContactDesk.Sending(form, mark, "", "192.0.2." + connections, Language.FRENCH)).outcome()).isEqualTo(Outcome.SENT);
        return database.sql("select cast(id as text) from message where body = :body").param("body", message).query(String.class).single();
    }

    private JsonNode list(String filter) {
        return harold.get("/api/messages?filter=" + filter).json().path("messages");
    }

    private List<String> names(String filter) {
        var names = new ArrayList<String>();
        list(filter).forEach(row -> names.add(row.path("name").asString()));
        return names;
    }

    private int unread() {
        return harold.get("/api/messages/unread").json().path("count").asInt();
    }

    private List<Map<String, Object>> formSubjects() {
        var all = new ArrayList<Map<String, Object>>();
        harold.get("/api/message-subjects").json().forEach(subject -> all.add(new LinkedHashMap<>(Map.of("id", subject.path("id").asString(),
                "name", Map.of("fr", subject.path("name").path("fr").asString(), "en", subject.path("name").path("en").asString()),
                "other", subject.path("other").asBoolean()))));
        return all;
    }

    private static Map<String, Object> subject(String french, String english) {
        return Map.of("name", Map.of("fr", french, "en", english), "other", false);
    }

    // ---------- lire et suivre ----------

    @Test
    @DisplayName("A-09 : sans message, la liste est vide et le menu n'annonce rien")
    void nothingYet() {
        JsonNode rows = harold.get("/api/messages").json();
        assertThat(rows.path("messages")).isEmpty();
        assertThat(rows.path("none").asBoolean()).isTrue();
        assertThat(rows.path("more").asBoolean()).isFalse();
        assertThat(unread()).isZero();
    }

    @Test
    @DisplayName("A-09, U-12 : ouvrir un message le marque comme lu. La liste ne donne ni son texte, ni l'adresse")
    void openMarksAsRead() {
        String id = receive("Camille", "Un texte à lire");
        JsonNode row = list("ALL").get(0);
        assertThat(row.path("status").asString()).isEqualTo("UNREAD");
        assertThat(row.toString()).doesNotContain("à lire", "@example.com");
        assertThat(unread()).isEqualTo(1);

        JsonNode message = harold.post("/api/messages/" + id + "/open").json();
        assertThat(message.path("body").asString()).isEqualTo("Un texte à lire");
        assertThat(message.path("email").asString()).isEqualTo("personne1@example.com");
        assertThat(message.path("status").asString()).isEqualTo("READ");
        assertThat(message.has("sending")).isFalse();
        assertThat(unread()).isZero();
        assertThat(harold.post("/api/messages/" + id + "/open").json().path("status").asString()).isEqualTo("READ");
    }

    @Test
    @DisplayName("V-08 : un message répondu, archivé puis désarchivé retrouve son état")
    void followUp() {
        String id = receive("Camille", "Bonjour");
        receive("Idriss", "Bonsoir");
        String message = "/api/messages/" + id;
        harold.post(message + "/open");
        assertThat(harold.post(message + "/answered", "answered", true).json().path("status").asString()).isEqualTo("ANSWERED");
        assertThat(names("ANSWERED")).containsExactly("Camille");
        assertThat(harold.post(message + "/archived", "archived", true).json().path("archived").asBoolean()).isTrue();
        assertThat(names("ALL")).containsExactly("Idriss");
        assertThat(names("ANSWERED")).isEmpty();
        assertThat(names("UNREAD")).containsExactly("Idriss");
        assertThat(names("ARCHIVED")).containsExactly("Camille");
        // Rouvrir un message répondu ne le fait pas redevenir « lu ».
        assertThat(harold.post(message + "/open").json().path("status").asString()).isEqualTo("ANSWERED");
        assertThat(harold.post(message + "/archived", "archived", false).json().path("status").asString()).isEqualTo("ANSWERED");
        assertThat(names("ALL")).containsExactly("Idriss", "Camille");
        assertThat(harold.post(message + "/answered", "answered", false).json().path("status").asString()).isEqualTo("READ");
        // Le même bouton, touché dans un deuxième onglet, ne change rien de plus.
        assertThat(harold.post(message + "/answered", "answered", false).json().path("status").asString()).isEqualTo("READ");
    }

    @Test
    @DisplayName("A-09 : cent vingt messages arrivent par cinquante, le plus récent d'abord. Un message archivé non lu ne compte plus")
    void manyMessages() {
        IntStream.range(0, 120).forEach(i -> receive("Personne " + i, "Message " + i));
        JsonNode first = harold.get("/api/messages").json();
        assertThat(first.path("messages")).hasSize(50);
        assertThat(first.path("messages").get(0).path("name").asString()).isEqualTo("Personne 119");
        assertThat(first.path("more").asBoolean()).isTrue();
        JsonNode all = harold.get("/api/messages?count=150").json();
        assertThat(all.path("messages")).hasSize(120);
        assertThat(all.path("more").asBoolean()).isFalse();
        assertThat(unread()).isEqualTo(120);
        harold.post("/api/messages/" + all.path("messages").get(0).path("id").asString() + "/archived", "archived", true);
        assertThat(unread()).isEqualTo(119);
        assertThat(harold.get("/api/messages?filter=PLUS").status()).isEqualTo(400);
        assertThat(harold.get("/api/messages?count=-1").json().path("messages")).hasSize(1);
    }

    // ---------- supprimer et oublier ----------

    @Test
    @DisplayName("V-07, V-08 : un message supprimé disparaît avec ses e-mails en attente. Le journal n'en garde que la date")
    void deletion() {
        String id = receive("Camille Martin", "À effacer");
        receive("Idriss", "À garder");
        assertThat(database.sql("select count(*) from outgoing_email where message_id is not null").query(Integer.class).single()).isEqualTo(4);
        assertThat(harold.post("/api/messages/" + id + "/delete").status()).isEqualTo(204);
        assertThat(names("ALL")).containsExactly("Idriss");
        assertThat(database.sql("select count(*) from outgoing_email where message_id is not null").query(Integer.class).single()).isEqualTo(2);
        assertThat(journal()).containsExactly("MESSAGE_DELETED");
        assertThat(database.sql("select journal::text from journal").query(String.class).single()).doesNotContain("Camille", "Martin", "effacer");
        // L'autre onglet, resté ouvert, l'apprend. Supprimer deux fois n'écrit qu'une ligne.
        for (String action : List.of("open", "answered", "archived")) {
            Answer gone = harold.post("/api/messages/" + id + "/" + action, "answered", true, "archived", true);
            assertThat(gone.status()).isEqualTo(404);
            assertThat(gone.problem()).isEqualTo("GONE");
        }
        assertThat(harold.post("/api/messages/" + id + "/delete").status()).isEqualTo(204);
        assertThat(journal()).hasSize(1);
    }

    @ParameterizedTest
    @CsvSource({"2026-12-26T13:05:00Z, 2027-12-26T13:05:00Z", "2028-02-29T10:00:00Z, 2029-02-28T10:00:00Z", "2027-02-28T10:00:00Z, 2028-02-28T10:00:00Z",
            "2026-12-31T23:30:00Z, 2027-12-31T23:30:00Z", "2027-03-28T00:30:00Z, 2028-03-28T00:30:00Z"})
    @DisplayName("R-09, U-14 : un message s'efface 12 mois après son arrivée, même un 29 février, quel que soit son état")
    void oneYear(Instant arrival, Instant erasure) {
        clock.advance(Duration.between(clock.instant(), arrival).minusSeconds(3));
        String id = receive("Camille", "Bonjour");
        // La session de Harold s'est fermée pendant que l'horloge avançait.
        harold = signIn(firefox());
        JsonNode message = harold.post("/api/messages/" + id + "/archived", "archived", true).json();
        // La date suit le calendrier français : l'heure d'été peut la déplacer d'une heure.
        assertThat(Instant.parse(message.path("eraseAt").asString())).isBetween(erasure.minus(Duration.ofHours(1)), erasure.plus(Duration.ofHours(1)));
        clock.advance(Duration.between(clock.instant(), erasure.minus(Duration.ofDays(1))));
        minute.passes();
        assertThat(count()).isEqualTo(1);
        clock.advance(Duration.ofDays(1).plusHours(1));
        minute.passes();
        assertThat(count()).isZero();
    }

    private int count() {
        return database.sql("select count(*) from message").query(Integer.class).single();
    }

    // ---------- protections ----------

    @Test
    @DisplayName("SEC-09 : le site public ne donne aucun message, et l'adresse d'une lettre demande une session")
    void privateMessages() {
        String id = receive("Camille", "Privé");
        for (String path : List.of("/api/messages", "/api/messages/unread", "/api/message-subjects", "/messages/" + id)) {
            assertThat(visitor().get(path).status()).as(path).isEqualTo(404);
        }
        assertThat(firefox().get("/messages/" + id).body()).doesNotContain("Camille", "Privé");
        assertThat(harold.get("/messages/" + id).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("SEC-07 : un texte piégé envoyé directement au serveur reste un texte, à l'arrivée comme à la lecture")
    void trappedTexts() {
        String trap = "<script>alert(1)</script> ${7*7} [[${7*7}]] javascript:alert(1) '; drop table message; --";
        Answer page = visitor().get("/fr/contact");
        Map<String, String> fields = filled(page, "name", "<b>x</b>", "company", "\"><img src=x>", "subject", subjects(page).get("Autre"), "other", "=1+1", "message", trap);
        clock.advance(Duration.ofSeconds(3));
        assertThat(visitor().submit("/fr/contact", JSON, fields).status()).isEqualTo(200);
        JsonNode message = harold.post("/api/messages/" + list("ALL").get(0).path("id").asString() + "/open").json();
        assertThat(message.path("body").asString()).isEqualTo(trap);
        assertThat(message.path("name").asString()).isEqualTo("<b>x</b>");
        assertThat(message.path("company").asString()).isEqualTo("\"><img src=x>");
        assertThat(message.path("subject").asString()).isEqualTo("Autre : =1+1");
        assertThat(harold.get("/api/messages").header("Content-Type")).startsWith("application/json");
    }

    // ---------- les objets du formulaire ----------

    @Test
    @DisplayName("R-02 : les objets changent sur le site, dans leur ordre. « Autre » reste le dernier")
    void subjectsChange() {
        List<Map<String, Object>> all = formSubjects();
        assertThat(all).hasSize(5);
        Map<String, Object> other = all.removeLast();
        all.addFirst(other);
        all.set(1, new LinkedHashMap<>(all.get(1)));
        all.get(1).put("name", Map.of("fr", " Un stage de six mois ", "en", "A six-month internship"));
        all.add(subject("Une conférence", "Talk"));
        Answer saved = harold.post("/api/message-subjects", "subjects", all);
        assertThat(saved.status()).isEqualTo(200);
        assertThat(subjects(visitor().get("/fr/contact")).keySet())
                .containsExactly("Un stage de six mois", "Une alternance", "Un projet", "Une question", "Une conférence", "Autre");
        assertThat(subjects(visitor().get("/en/contact")).keySet())
                .containsExactly("A six-month internship", "Apprenticeship", "Project", "Question", "Talk", "Other");
        assertThat(journal()).containsExactly("SETTINGS_CHANGED");
        // Rien n'a changé : le journal ne le dit pas deux fois.
        harold.post("/api/message-subjects", "subjects", formSubjects());
        assertThat(journal()).hasSize(1);
    }

    @Test
    @DisplayName("R-02 : trois objets au moins et six au plus, « Autre » compris")
    void subjectCount() {
        List<Map<String, Object>> all = formSubjects();
        List<Map<String, Object>> two = List.of(all.getFirst(), all.getLast());
        assertThat(harold.post("/api/message-subjects", "subjects", two).problem()).isEqualTo("TOO_FEW_SUBJECTS");
        // « Autre » absent de l'envoi reste quand même, et compte.
        assertThat(harold.post("/api/message-subjects", "subjects", List.of(all.getFirst())).problem()).isEqualTo("TOO_FEW_SUBJECTS");
        assertThat(harold.post("/api/message-subjects", "subjects", all.subList(0, 2)).status()).isEqualTo(200);
        assertThat(formSubjects()).hasSize(3);
        var seven = new ArrayList<>(formSubjects());
        IntStream.range(0, 4).forEach(i -> seven.add(subject("Objet " + i, "Subject " + i)));
        assertThat(harold.post("/api/message-subjects", "subjects", seven).problem()).isEqualTo("TOO_MANY_SUBJECTS");
        assertThat(harold.post("/api/message-subjects", "subjects", seven.subList(0, 6)).status()).isEqualTo(200);
        assertThat(formSubjects()).hasSize(6);
    }

    @ParameterizedTest
    @ValueSource(strings = {"[]", "[null]", "[{\"other\":false}]", "[{\"name\":null,\"other\":true}]"})
    @DisplayName("R-06 : un objet a son nom dans les deux langues")
    void missingNames(String list) {
        assertThat(harold.send("POST", "/api/message-subjects", "{\"subjects\":" + list + "}").status()).isEqualTo(422);
        List<Map<String, Object>> all = formSubjects();
        all.addFirst(subject("Un cours", " "));
        assertThat(harold.post("/api/message-subjects", "subjects", all).problem()).isEqualTo("NAME_MISSING");
        assertThat(formSubjects()).hasSize(5);
    }

    @Test
    @DisplayName("R-02 : un objet renommé ou retiré ne change pas les messages reçus. Une page déjà ouverte peut encore l'envoyer")
    void removedSubject() {
        receive("Camille", "Avant");
        Answer opened = visitor().get("/fr/contact");
        List<Map<String, Object>> all = formSubjects();
        assertThat(harold.post("/api/message-subjects", "subjects", all.subList(1, 5)).status()).isEqualTo(200);
        assertThat(subjects(visitor().get("/fr/contact"))).doesNotContainKey("Un stage");
        assertThat(list("ALL").get(0).path("subject").asString()).isEqualTo("Un stage");
        clock.advance(Duration.ofSeconds(3));
        assertThat(visitor().submit("/fr/contact", JSON, filled(opened, "message", "Page ouverte avant")).status()).isEqualTo(200);
        assertThat(list("ALL").get(0).path("subject").asString()).isEqualTo("Un stage");
    }
}

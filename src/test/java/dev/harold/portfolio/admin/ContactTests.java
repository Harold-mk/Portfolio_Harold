package dev.harold.portfolio.admin;

import static dev.harold.portfolio.admin.ContactForms.JSON;
import static dev.harold.portfolio.admin.ContactForms.PAGE;
import static dev.harold.portfolio.admin.ContactForms.filled;
import static dev.harold.portfolio.admin.ContactForms.mark;
import static dev.harold.portfolio.admin.ContactForms.subjects;
import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.alert.TestMailbox.Email;
import dev.harold.portfolio.core.message.ContactDesk;
import dev.harold.portfolio.core.message.ContactDesk.Outcome;
import dev.harold.portfolio.core.message.ContactForm;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;

/** Un visiteur écrit à Harold (U-07) : le vrai formulaire, la vraie base et la messagerie d'essai. */
class ContactTests extends AdminTest {

    private static final Duration LONG_ENOUGH = Duration.ofSeconds(3);

    @Autowired
    ContactDesk desk;

    @BeforeEach
    void account() {
        createAccount();
    }

    private Answer open(String path) {
        Answer page = visitor().get(path);
        assertThat(page.status()).isEqualTo(200);
        return page;
    }

    /** Ouvre la page, attend trois secondes, puis envoie. */
    private Answer send(String... changes) {
        Map<String, String> fields = filled(open("/fr/contact"), changes);
        clock.advance(LONG_ENOUGH);
        return visitor().submit("/fr/contact", JSON, fields);
    }

    /** Un envoi depuis une autre connexion que celle des tests. */
    private Outcome sendFrom(String connection, String email, String message) {
        String mark = desk.newMark();
        clock.advance(LONG_ENOUGH);
        var form = new ContactForm("Camille", email, "", subjects(open("/fr/contact")).get("Un projet"), "", message);
        return desk.receive(new ContactDesk.Sending(form, mark, "", connection, Language.FRENCH)).outcome();
    }

    private int messages() {
        return database.sql("select count(*) from message").query(Integer.class).single();
    }

    private static String readable(Email email) {
        return email.text().replace("\u200B", "").replaceAll("[\\s\\u00a0]+", " ").strip();
    }

    // ---------- l'envoi ----------

    @Test
    @DisplayName("U-07, R-02 : un message juste est gardé en entier, avec son objet en français")
    void messageIsKept() {
        Answer answer = send();
        assertThat(answer.status()).isEqualTo(200);
        assertThat(answer.json().path("sent").asBoolean()).isTrue();
        assertThat(answer.json().path("day").asString()).isEqualTo("25 déc");
        assertThat(answer.json().path("year").asString()).isEqualTo("2026");
        assertThat(answer.header("Cache-Control")).contains("no-store");

        Map<String, Object> kept = database.sql("select * from message").query().singleRow();
        assertThat(kept).containsEntry("name", "Camille Martin").containsEntry("email", "camille.martin@example.com").containsEntry("company", "Atelier Inventé")
                .containsEntry("subject", "Un stage").containsEntry("body", "Bonjour Harold,\n\nSeriez-vous disponible pour un échange ?")
                .containsEntry("language", "fr").containsEntry("status", "UNREAD").containsEntry("archived", false);
        // Ni la connexion, ni le navigateur : le site ne garde que ce que le visiteur a écrit.
        assertThat(kept.keySet()).containsExactlyInAnyOrder("id", "received_at", "erase_at", "language", "name", "email", "company", "subject", "body", "status", "archived", "sending");
    }

    @Test
    @DisplayName("R-02 : la page anglaise garde l'objet en français, et « Autre » avec sa précision")
    void englishMessage() {
        Answer page = open("/en/contact");
        assertThat(subjects(page).keySet()).containsExactly("Internship", "Apprenticeship", "Project", "Question", "Other");
        Map<String, String> fields = filled(page, "subject", subjects(page).get("Other"), "other", "a talk");
        clock.advance(LONG_ENOUGH);
        Answer answer = visitor().submit("/en/contact", JSON, fields);
        assertThat(answer.json().path("day").asString()).isEqualTo("Dec 25");
        assertThat(database.sql("select subject || ' | ' || language from message").query(String.class).single()).isEqualTo("Autre : a talk | en");
    }

    @Test
    @DisplayName("U-07 : chaque erreur revient sous le nom de son champ, dans la langue de la page")
    void faults() {
        Answer french = send("name", " ", "email", "camille.exemple.fr", "subject", "", "message", "m".repeat(5_240));
        assertThat(french.status()).isEqualTo(422);
        assertThat(french.json().path("sent").asBoolean()).isFalse();
        assertThat(french.json().path("faults").path("name").asString()).isEqualTo("Indiquez votre nom.");
        assertThat(french.json().path("faults").path("email").asString()).isEqualTo("Il manque le signe @ dans l’adresse.");
        assertThat(french.json().path("faults").path("subject").asString()).isEqualTo("Choisissez un objet.");
        assertThat(french.json().path("faults").path("message").asString()).isEqualTo("Votre message a 5\u202f240 signes, pour 5\u202f000 au plus.");

        Map<String, String> fields = filled(open("/en/contact"), "message", "m".repeat(5_240), "name", "n".repeat(95));
        Answer english = visitor().submit("/en/contact", JSON, fields);
        assertThat(english.json().path("faults").path("message").asString()).isEqualTo("Your message is 5,240 characters long. The limit is 5,000.");
        assertThat(english.json().path("faults").path("name").asString()).isEqualTo("This text is 95 characters long. The limit is 80.");
        assertThat(messages()).isZero();
        assertThat(inbox.read()).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"un-objet", "00000000-0000-0000-0000-000000000000", "1' or '1'='1"})
    @DisplayName("SEC-07 : un objet inventé n'existe pas")
    void inventedSubject(String subject) {
        assertThat(send("subject", subject).json().path("faults").path("subject").asString()).isEqualTo("Choisissez un objet.");
        assertThat(messages()).isZero();
    }

    // ---------- un seul message ----------

    @Test
    @DisplayName("U-07 : le même formulaire envoyé deux fois ne donne qu'un message, une alerte et un accusé")
    void sameFormTwice() {
        Map<String, String> fields = filled(open("/fr/contact"));
        clock.advance(LONG_ENOUGH);
        assertThat(visitor().submit("/fr/contact", JSON, fields).status()).isEqualTo(200);
        // La réponse s'est perdue : la page renvoie le même texte, dix minutes plus tard.
        clock.advance(Duration.ofMinutes(10));
        Answer again = visitor().submit("/fr/contact", JSON, fields);
        assertThat(again.status()).isEqualTo(200);
        assertThat(again.json().path("sent").asBoolean()).isTrue();
        assertThat(messages()).isEqualTo(1);
        assertThat(inbox.subjects()).containsExactlyInAnyOrder("Nouveau message : Un stage", "Votre message est arrivé");
    }

    @Test
    @DisplayName("U-07 : un double clic, même au même instant, ne donne qu'un message, et les deux envois sont confirmés")
    void doubleClick() throws Exception {
        IntStream.range(0, 4).forEach(i -> assertThat(send("message", "Message " + i).status()).isEqualTo(200));
        Map<String, String> fields = filled(open("/fr/contact"), "message", "Le cinquième");
        clock.advance(LONG_ENOUGH);
        List<Integer> answers = together(IntStream.range(0, 6).<Callable<Integer>>mapToObj(i -> () -> visitor().submit("/fr/contact", JSON, fields).status()).toList());
        assertThat(answers).containsOnly(200);
        assertThat(messages()).isEqualTo(5);
    }

    @Test
    @DisplayName("U-07 : la même page peut envoyer un deuxième message, différent")
    void anotherMessageFromTheSamePage() {
        Answer page = open("/fr/contact");
        clock.advance(LONG_ENOUGH);
        assertThat(visitor().submit("/fr/contact", JSON, filled(page)).status()).isEqualTo(200);
        assertThat(visitor().submit("/fr/contact", JSON, filled(page, "message", "J'oubliais : merci.")).status()).isEqualTo(200);
        assertThat(messages()).isEqualTo(2);
    }

    // ---------- les robots ----------

    @Test
    @DisplayName("R-03, SEC-11 : un champ piège rempli est refusé, et le refus se voit. Aucune case à cocher ne demande une preuve")
    void trap() {
        database.sql("insert into site_setting (name, value) values ('EMAIL', 'bonjour@example.com')").update();
        events.publishEvent(new dev.harold.portfolio.core.SiteChanges.SiteChanged());
        assertThat(visitor().get("/fr/contact").body()).contains("name=\"site\"").doesNotContain("type=\"checkbox\"");
        Answer answer = send("site", "https://spam.example");
        assertThat(answer.status()).isEqualTo(422);
        assertThat(answer.json().path("sent").asBoolean()).isFalse();
        assertThat(answer.json().path("refusal").asString())
                .isEqualTo("Votre message n’est pas parti. Votre texte est conservé\u00a0: réessayez dans un instant, ou écrivez-moi à bonjour@example.com.");
        assertThat(messages()).isZero();
        assertThat(inbox.read()).isEmpty();
    }

    @Test
    @DisplayName("SEC-11 : un envoi en moins de trois secondes est refusé, puis accepté une fois le délai passé")
    void tooFast() {
        Map<String, String> fields = filled(open("/fr/contact"));
        clock.advance(Duration.ofMillis(2_999));
        Answer answer = visitor().submit("/fr/contact", JSON, fields);
        assertThat(answer.status()).isEqualTo(422);
        assertThat(answer.json().path("refusal").asString())
                .isEqualTo("Votre message n’est pas parti\u00a0: l’envoi était trop rapide. Attendez quelques secondes, puis réessayez.");
        assertThat(answer.json().has("mark")).isFalse();
        assertThat(messages()).isZero();
        clock.advance(Duration.ofMillis(1));
        assertThat(visitor().submit("/fr/contact", JSON, fields).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("SEC-11 : une page falsifiée est refusée. Elle reçoit une marque neuve, qui marche au deuxième essai")
    void falsifiedMark() {
        String good = mark(open("/fr/contact"));
        clock.advance(LONG_ENOUGH);
        String changed = (good.charAt(0) == 'A' ? 'B' : 'A') + good.substring(1);
        for (String mark : List.of("", "x", changed, good.substring(1), good + "A", "é", "-".repeat(75), "A".repeat(75))) {
            Map<String, String> fields = filled(open("/fr/contact"), "mark", mark);
            Answer answer = visitor().submit("/fr/contact", JSON, fields);
            assertThat(answer.status()).as(mark).isEqualTo(422);
            assertThat(answer.json().path("refusal").asString()).startsWith("Votre message n’est pas parti.");
            fields.put("mark", answer.json().path("mark").asString());
            assertThat(visitor().submit("/fr/contact", JSON, fields).status()).as("encore trop rapide").isEqualTo(422);
        }
        assertThat(messages()).isZero();
        Map<String, String> fields = filled(open("/fr/contact"), "mark", "");
        fields.put("mark", visitor().submit("/fr/contact", JSON, fields).json().path("mark").asString());
        clock.advance(LONG_ENOUGH);
        assertThat(visitor().submit("/fr/contact", JSON, fields).status()).isEqualTo(200);
        fields.remove("mark");
        assertThat(visitor().submit("/fr/contact", JSON, fields).status()).isEqualTo(422);
    }

    @Test
    @DisplayName("V-14 : une page ouverte depuis la veille envoie encore son message")
    void pageOpenedYesterday() {
        Map<String, String> fields = filled(open("/fr/contact"));
        clock.advance(Duration.ofHours(30));
        assertThat(visitor().submit("/fr/contact", JSON, fields).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("SEC-11 : le sixième message d'une connexion est refusé pendant une heure, et le refus donne la raison")
    void sixthMessage() {
        IntStream.range(0, 5).forEach(i -> assertThat(send("message", "Message " + i).status()).isEqualTo(200));
        Answer sixth = send("message", "Message 5");
        assertThat(sixth.status()).isEqualTo(429);
        // Sans adresse affichée sur le site, la phrase s'arrête avant.
        assertThat(sixth.json().path("refusal").asString())
                .isEqualTo("Cinq messages sont déjà partis de cette connexion depuis une heure. Votre texte est conservé\u00a0: réessayez plus tard.");
        assertThat(messages()).isEqualTo(5);
        assertThat(sendFrom("192.0.2.7", "autre@example.com", "D'une autre connexion")).isEqualTo(Outcome.SENT);
        clock.advance(Duration.ofHours(1));
        assertThat(send("message", "Message 5").status()).isEqualTo(200);
        assertThat(messages()).isEqualTo(7);
    }

    @Test
    @DisplayName("SEC-11 : derrière Caddy, la limite suit l'adresse du visiteur, et non celle de Caddy")
    void behindTheProxy() {
        for (String visitor : List.of("192.0.2.7", "192.0.2.8")) {
            for (int i = 0; i < 6; i++) {
                Map<String, String> fields = filled(open("/fr/contact"), "message", "Message " + i, "email", "a" + i + "@example.com");
                clock.advance(LONG_ENOUGH);
                assertThat(visitor().from(visitor).submit("/fr/contact", JSON, fields).status()).as(visitor + ", " + i).isEqualTo(i < 5 ? 200 : 429);
            }
        }
    }

    @Test
    @DisplayName("SEC-11 : vingt envois lancés au même instant ne passent pas mieux que cinq l'un après l'autre")
    void twentyAtOnce() throws Exception {
        List<Map<String, String>> forms = IntStream.range(0, 20).mapToObj(i -> filled(open("/fr/contact"), "message", "Message " + i)).toList();
        clock.advance(LONG_ENOUGH);
        List<Integer> answers = together(forms.stream().<Callable<Integer>>map(form -> () -> visitor().submit("/fr/contact", JSON, form).status()).toList());
        assertThat(answers.stream().filter(status -> status == 200)).hasSize(5);
        assertThat(answers.stream().filter(status -> status == 429)).hasSize(15);
        assertThat(messages()).isEqualTo(5);
    }

    @Test
    @DisplayName("SEC-11 : en IPv6, toutes les adresses d'un même accès comptent ensemble")
    void ipv6Network() {
        for (int i = 0; i < 5; i++) {
            assertThat(sendFrom("2001:db8:1:2::" + i, "a" + i + "@example.com", "Message " + i)).isEqualTo(Outcome.SENT);
        }
        assertThat(sendFrom("2001:db8:1:2:ffff::9", "b@example.com", "Un de plus")).isEqualTo(Outcome.TOO_MANY);
        assertThat(sendFrom("2001:db8:1:3::1", "c@example.com", "D'un autre accès")).isEqualTo(Outcome.SENT);
    }

    @Test
    @DisplayName("SEC-11, SEC-12 : la base ne garde ni l'adresse de connexion, ni l'adresse d'un accusé, et ses empreintes s'effacent")
    void digestsAreForgotten() {
        send();
        String kept = database.sql("select encode(connection, 'hex') from contact_sending").query(String.class).single()
                + database.sql("select encode(address, 'hex') from contact_acknowledgement").query(String.class).single();
        assertThat(kept).hasSize(128);
        minute.passes();
        assertThat(rows("contact_sending")).isEqualTo(1);
        clock.advance(Duration.ofHours(1));
        minute.passes();
        assertThat(rows("contact_sending")).isZero();
        assertThat(rows("contact_acknowledgement")).isEqualTo(1);
        clock.advance(Duration.ofHours(23));
        minute.passes();
        assertThat(rows("contact_acknowledgement")).isZero();
    }

    @Test
    @DisplayName("SEC-11, SEC-15 : une demande mal faite est refusée sans panne")
    void malformedRequests() {
        assertThat(visitor().post("/fr/contact", "name", "Camille").status()).isEqualTo(415);
        assertThat(visitor().submit("/fr/contact", JSON, Map.of()).status()).isEqualTo(422);
        assertThat(visitor().submit("/fr/a-propos", JSON, Map.of()).status()).isIn(404, 405);
        assertThat(visitor().submit("/en/contact", "", Map.of("name", "%zz")).status()).isEqualTo(422);
        assertThat(messages()).isZero();
    }

    @Test
    @DisplayName("SEC-11 : le serveur refuse de lire un envoi de trois millions de signes")
    void hugeSending() {
        Map<String, String> fields = filled(open("/fr/contact"), "message", "m".repeat(3_000_000));
        clock.advance(LONG_ENOUGH);
        int status;
        try {
            status = visitor().submit("/fr/contact", JSON, fields).status();
        } catch (UncheckedIOException cut) {
            // Il ferme la connexion sans attendre la fin.
            status = 413;
        }
        assertThat(status).isBetween(400, 422);
        assertThat(messages()).isZero();
        assertThat(open("/fr/contact").status()).isEqualTo(200);
    }

    @Test
    @DisplayName("A-01 : le formulaire ne répond pas à l'adresse de l'administration")
    void adminHost() {
        Map<String, String> fields = filled(open("/fr/contact"));
        clock.advance(LONG_ENOUGH);
        assertThat(firefox().submit("/fr/contact", JSON, fields).status()).isIn(401, 403, 404);
        assertThat(messages()).isZero();
    }

    // ---------- sans JavaScript ----------

    @Test
    @DisplayName("U-07 : sans JavaScript, la page revient avec sa confirmation")
    void sentWithoutScript() {
        Map<String, String> fields = filled(open("/fr/contact"));
        clock.advance(LONG_ENOUGH);
        Answer page = visitor().submit("/fr/contact", PAGE, fields);
        assertThat(page.status()).isEqualTo(200);
        assertThat(page.header("Content-Type")).startsWith("text/html");
        assertThat(page.header("Content-Security-Policy")).contains("form-action 'self'");
        assertThat(page.body()).contains("Message envoyé.</h2>", "<b data-sent-to>camille.martin@example.com</b>", "enveloppe--partie", ">25 déc</text>", ">2026</text>")
                .doesNotContain("<form");
        assertThat(messages()).isEqualTo(1);
    }

    @Test
    @DisplayName("U-07 : sans JavaScript, chaque erreur est sous son champ et rien de ce qui est écrit ne se perd")
    void faultsWithoutScript() {
        Answer opened = open("/fr/contact");
        String project = subjects(opened).get("Un projet");
        Map<String, String> fields = filled(opened, "email", "camille@exemple", "company", "Dupont & \"Fils\"", "subject", project, "message", "");
        clock.advance(LONG_ENOUGH);
        Answer page = visitor().submit("/fr/contact", PAGE, fields);
        assertThat(page.status()).isEqualTo(422);
        assertThat(page.body()).contains("L’adresse est incomplète. Exemple\u00a0: nom@domaine.fr</p>", "Écrivez votre message.</p>", "value=\"Camille Martin\"",
                "value=\"Dupont &amp; &quot;Fils&quot;\"", "aria-describedby=\"email-fault\"", "aria-describedby=\"message-fault\"").doesNotContain("aria-describedby=\"name-fault\"");
        assertThat(page.body()).containsPattern("<input type=\"radio\" name=\"subject\"[^>]*value=\"" + project + "\"[^>]*checked=\"checked\"");
        // La marque reste : le deuxième essai ne se fait pas refuser comme trop rapide.
        assertThat(mark(page)).isEqualTo(fields.get("mark"));
        fields.putAll(Map.of("email", "camille@example.com", "message", "Bonjour"));
        assertThat(visitor().submit("/fr/contact", PAGE, fields).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("SEC-07 : ce que le visiteur a écrit revient toujours comme du texte")
    void trappedTextsComeBackAsText() {
        String trap = "\"><script>alert(1)</script></textarea><img src=x onerror=alert(1)>";
        Answer page = visitor().submit("/en/contact", PAGE, filled(open("/en/contact"), "name", trap, "email", trap, "company", trap, "other", trap, "message", trap,
                "subject", trap, "mark", trap));
        assertThat(page.status()).isEqualTo(422);
        assertThat(page.body()).contains("&lt;script&gt;alert(1)").doesNotContain("<script>alert", "<img src=x", "</textarea><img");
    }

    @Test
    @DisplayName("V-14 : une panne se dit, avec ou sans JavaScript, et le texte reste")
    void siteFailure() {
        Map<String, String> fields = filled(open("/fr/contact"));
        clock.advance(LONG_ENOUGH);
        database.sql("alter table message rename to message_away").update();
        try {
            Answer answer = visitor().submit("/fr/contact", JSON, fields);
            assertThat(answer.status()).isEqualTo(503);
            assertThat(answer.json().path("refusal").asString()).startsWith("Votre message n’est pas parti. Votre texte est conservé");
            Answer page = visitor().submit("/fr/contact", PAGE, fields);
            assertThat(page.status()).isEqualTo(503);
            assertThat(page.body()).contains("Votre message n’est pas parti.", "Seriez-vous disponible pour un échange ?</textarea>", "value=\"Camille Martin\"");
        } finally {
            database.sql("alter table message_away rename to message").update();
        }
        assertThat(rows("contact_sending")).isZero();
        assertThat(visitor().submit("/fr/contact", JSON, fields).status()).isEqualTo(200);
    }

    // ---------- la page ----------

    @Test
    @DisplayName("R-08, SEC-11 : la page reste préparée, et chaque visite y trouve sa propre marque")
    void everyVisitHasItsMark() {
        Answer first = open("/fr/contact");
        Answer second = open("/fr/contact");
        assertThat(mark(first)).hasSize(ContactDesk.MARK_LENGTH).isNotEqualTo(mark(second));
        assertThat(first.body().replace(mark(first), "")).isEqualTo(second.body().replace(mark(second), ""));
        assertThat(first.header("Cache-Control")).isEqualTo("no-cache, private");
        assertThat(first.header("ETag")).isEmpty();
        assertThat(first.headers()).doesNotContainKeys("set-cookie", "Set-Cookie");
        assertThat(open("/fr/a-propos").header("ETag")).isNotEmpty();
    }

    @Test
    @DisplayName("P-12 : « Me joindre autrement » ne montre que les coordonnées écrites dans Réglages, avec leur icône")
    void otherWays() {
        assertThat(open("/fr/contact").body()).doesNotContain("Me joindre autrement", "mailto:");
        Browser harold = signIn(firefox());
        harold.post("/api/contact", "email", "bonjour@example.com", "linkedin", "https://www.linkedin.com/in/exemple");
        assertThat(open("/fr/contact").body()).containsSubsequence("Me joindre autrement</h2>", "href=\"mailto:bonjour@example.com\"", "href=\"https://www.linkedin.com/in/exemple\"",
                "linkedin-black-", "linkedin-white-").doesNotContain("github-black", "href=\"/cv\"");
        harold.post("/api/contact", "github", "https://github.com/exemple");
        assertThat(open("/en/contact").body()).containsSubsequence("Other ways to reach me</h2>", "https://github.com/exemple", "github-black-", "github-white-");
    }

    // ---------- les e-mails ----------

    @Test
    @DisplayName("R-04 : l'alerte dit qui écrit et pour quoi, sans le texte du message ni aucun lien")
    void alert() {
        send("subject", subjects(open("/fr/contact")).get("Une alternance"));
        Email alert = inbox.read().stream().filter(email -> email.recipients().contains(EMAIL)).findFirst().orElseThrow();
        assertThat(alert.subject()).isEqualTo("Nouveau message : Une alternance");
        assertThat(readable(alert)).isEqualTo("Camille Martin, Atelier Inventé, vous a écrit le 25 décembre à 14 h 05. "
                + "Son message est dans l’administration, rubrique Messages. Cette alerte ne contient jamais de lien.");
        assertThat(alert.text() + alert.html()).doesNotContain("disponible", "camille.martin", "href", "http://", "https://");
        assertThat(alert.automatic()).isEmpty();
    }

    @Test
    @DisplayName("SEC-07 : dans l'alerte, du code, une adresse web ou un retour à la ligne restent du texte")
    void trappedAlert() {
        send("name", "<b>Eve</b> https://piege.example/x\r\nBcc: tous@example.com", "company", "www.piege.example", "subject", subjects(open("/fr/contact")).get("Autre"),
                "other", "gagnez sur piege.example\r\nX-Injecte: oui");
        Email alert = inbox.read().stream().filter(email -> email.recipients().contains(EMAIL)).findFirst().orElseThrow();
        assertThat(alert.recipients()).containsExactly(EMAIL);
        assertThat(alert.html()).contains("&lt;b&gt;Eve&lt;/\u200Bb&gt;").doesNotContain("<b>Eve");
        // Un espace invisible coupe chaque adresse : la messagerie n'en fait pas un lien.
        assertThat(alert.subject() + alert.text() + alert.html()).doesNotContain("piege.example", "https://", "tous@example");
        assertThat(alert.subject().replace("\u200B", "")).isEqualTo("Nouveau message : Autre : gagnez sur piege.example X-Injecte: oui");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "/fr/contact | Votre message est arrivé | Merci pour votre message. Je le lis et je vous réponds à cette adresse. | E-mail automatique. Vous n’avez pas écrit sur mon site ? | lang=\"fr\"",
            "/en/contact | Your message has arrived | Thank you for your message. I’ll read it and reply to you at this address. | Automatic email. You didn’t write on my site? | lang=\"en\""})
    @DisplayName("SEC-12 : l'accusé est dans la langue de la page, sans aucun mot du visiteur, et se dit automatique")
    void acknowledgement(String path, String subject, String text, String note, String language) {
        Map<String, String> fields = filled(open(path), "name", "Zorglub", "company", "Bidule", "message", "Un texte à ne pas renvoyer");
        clock.advance(LONG_ENOUGH);
        visitor().submit(path, JSON, fields);
        Email email = inbox.read().stream().filter(received -> received.recipients().contains("camille.martin@example.com")).findFirst().orElseThrow();
        assertThat(email.subject()).isEqualTo(subject);
        assertThat(readable(email)).startsWith(text + " " + note);
        assertThat(email.automatic()).isEqualTo("auto-replied");
        assertThat(email.html()).contains(language, "alt=\"Harold\"");
        assertThat(email.text() + email.html()).doesNotContain("Zorglub", "Bidule", "renvoyer", "href", "http://", "https://");
    }

    @Test
    @DisplayName("SEC-12 : deux messages le même jour donnent deux alertes et un seul accusé, malgré les majuscules et « +1 »")
    void oneAcknowledgementADay() {
        send("message", "Premier");
        send("message", "Deuxième");
        send("message", "Troisième", "email", "Camille.Martin+1@EXAMPLE.com");
        assertThat(inbox.subjects()).containsExactlyInAnyOrder("Nouveau message : Un stage", "Nouveau message : Un stage", "Nouveau message : Un stage", "Votre message est arrivé");
        inbox.empty();
        clock.advance(Duration.ofHours(24));
        send("message", "Le lendemain");
        assertThat(inbox.subjects()).containsExactlyInAnyOrder("Nouveau message : Un stage", "Votre message est arrivé");
    }

    @Test
    @DisplayName("R-04, SEC-12 : trente messages donnent vingt alertes, un résumé et vingt accusés. Les trente messages sont gardés")
    void thirtyMessages() {
        for (int i = 0; i < 30; i++) {
            assertThat(sendFrom("192.0.2." + i, "personne" + i + "@example.com", "Message " + i)).isEqualTo(Outcome.SENT);
        }
        // La messagerie en reçoit vingt par passage.
        inbox.read();
        Map<String, Long> sent = inbox.subjects().stream().collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
        assertThat(sent).isEqualTo(Map.of("Nouveau message : Un projet", 20L, "Votre message est arrivé", 20L));
        assertThat(messages()).isEqualTo(30);
        inbox.empty();

        clock.advance(Duration.ofHours(24));
        minute.passes();
        Email summary = inbox.read().getFirst();
        assertThat(inbox.read()).hasSize(1);
        assertThat(summary.recipients()).containsExactly(EMAIL);
        assertThat(summary.subject()).isEqualTo("10 autres messages en 24 heures");
        assertThat(readable(summary)).isEqualTo("Ils sont arrivés après les vingt premières alertes, entre le 25 décembre à 14 h 06 et le 25 décembre à 14 h 07. "
                + "Un tel nombre vient souvent d’un robot. Tous sont dans l’administration, rubrique Messages.");
        inbox.empty();
        assertThat(sendFrom("192.0.2.1", "encore@example.com", "Le lendemain")).isEqualTo(Outcome.SENT);
        assertThat(inbox.subjects()).containsExactlyInAnyOrder("Nouveau message : Un projet", "Votre message est arrivé");
    }

    @Test
    @DisplayName("V-14 : la messagerie est en panne, le message est gardé. L'alerte est retentée, l'accusé est abandonné après 24 heures")
    void mailFailure() {
        send();
        database.sql("update outgoing_email set recipient = 'illisible ' || recipient").update();
        assertThat(inbox.read()).isEmpty();
        assertThat(messages()).isEqualTo(1);
        assertThat(rows("outgoing_email")).isEqualTo(2);
        clock.advance(Duration.ofHours(24));
        assertThat(inbox.read()).isEmpty();
        assertThat(database.sql("select kind from outgoing_email").query(String.class).list()).containsExactly("ALERT");
        clock.advance(Duration.ofDays(3));
        database.sql("update outgoing_email set recipient = :email").param("email", EMAIL).update();
        assertThat(inbox.subjects()).containsExactly("Nouveau message : Un stage");
    }

    private int rows(String table) {
        return database.sql("select count(*) from " + table).query(Integer.class).single();
    }

    private static <T> List<T> together(List<Callable<T>> tasks) throws Exception {
        try (var threads = Executors.newFixedThreadPool(tasks.size())) {
            return threads.invokeAll(tasks).stream().map(task -> {
                try {
                    return task.get();
                } catch (Exception failure) {
                    throw new IllegalStateException(failure);
                }
            }).toList();
        }
    }
}

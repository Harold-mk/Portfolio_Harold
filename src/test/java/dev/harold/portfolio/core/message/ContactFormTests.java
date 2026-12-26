package dev.harold.portfolio.core.message;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.message.ContactForm.Fault;
import dev.harold.portfolio.core.message.ContactForm.Field;
import dev.harold.portfolio.core.message.ContactForm.Problem;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** Les contrôles du formulaire (R-02), sans base ni page. */
class ContactFormTests {

    private static final MessageSubject PROJECT = new MessageSubject(UUID.randomUUID(), new Text("Un projet", "Project"), false);
    private static final MessageSubject OTHER = new MessageSubject(UUID.randomUUID(), new Text("Autre", "Other"), true);

    private static ContactForm form(String name, String email, String company, String other, String message) {
        return new ContactForm(name, email, company, "x", other, message);
    }

    private static List<Fault> emailFaults(String email) {
        return form("Camille", email, "", "", "Bonjour").faults(PROJECT);
    }

    @Test
    @DisplayName("R-02 : chaque champ obligatoire vide a sa phrase, dans l'ordre du formulaire")
    void emptyFields() {
        assertThat(new ContactForm(null, null, null, null, null, null).faults(null)).containsExactly(new Fault(Field.NAME, Problem.MISSING, 0),
                new Fault(Field.EMAIL, Problem.MISSING, 0), new Fault(Field.SUBJECT, Problem.MISSING, 0), new Fault(Field.MESSAGE, Problem.MISSING, 0));
        assertThat(form(" \u00a0\n\t", "\u200B", "", "", " \r\n \u00a0 ").faults(PROJECT)).extracting(Fault::field)
                .containsExactly(Field.NAME, Field.EMAIL, Field.MESSAGE);
        assertThat(form("Camille", "camille@exemple.fr", "", "", "Bonjour").faults(PROJECT)).isEmpty();
    }

    @Test
    @DisplayName("R-02 : « Autre » demande une précision, les autres objets non")
    void otherNeedsAWord() {
        assertThat(form("Camille", "camille@exemple.fr", "", " ", "Bonjour").faults(OTHER)).containsExactly(new Fault(Field.OTHER, Problem.MISSING, 0));
        assertThat(form("Camille", "camille@exemple.fr", "", "une relecture", "Bonjour").faults(OTHER)).isEmpty();
        assertThat(form("Camille", "camille@exemple.fr", "", "o".repeat(81), "Bonjour").faults(OTHER)).containsExactly(new Fault(Field.OTHER, Problem.TOO_LONG, 81));
        assertThat(form("Camille", "camille@exemple.fr", "", "o".repeat(81), "Bonjour").faults(PROJECT)).isEmpty();
    }

    @Test
    @DisplayName("R-02 : chaque champ accepte sa plus grande longueur, et un signe de plus se dit sans rien couper")
    void longestTexts() {
        String email = "a".repeat(243) + "@exemple.fr";
        assertThat(form("n".repeat(80), email, "e".repeat(80), "", "m".repeat(5_000)).faults(PROJECT)).isEmpty();
        var tooLong = form("n".repeat(81), "a" + email, "e".repeat(81), "", "m".repeat(5_001));
        assertThat(tooLong.faults(PROJECT)).containsExactly(new Fault(Field.NAME, Problem.TOO_LONG, 81), new Fault(Field.EMAIL, Problem.TOO_LONG, 255),
                new Fault(Field.COMPANY, Problem.TOO_LONG, 81), new Fault(Field.MESSAGE, Problem.TOO_LONG, 5_001));
        assertThat(tooLong.message()).hasSize(5_001);
    }

    @Test
    @DisplayName("R-02 : un émoji et un retour à la ligne comptent chacun pour un signe, comme dans la page")
    void signs() {
        assertThat(form("Camille", "camille@exemple.fr", "", "", "👋".repeat(5_000)).faults(PROJECT)).isEmpty();
        String lines = "a\r\n".repeat(2_499) + "ab";
        assertThat(form("Camille", "camille@exemple.fr", "", "", lines).faults(PROJECT)).isEmpty();
        assertThat(form("Camille", "camille@exemple.fr", "", "", lines).message()).hasSize(5_000).doesNotContain("\r");
    }

    @ParameterizedTest
    @ValueSource(strings = {"camille@exemple.fr", "camille+stage@exemple.fr", "camille.martin-durand@mon-entreprise.exemple.fr", "o'neil@exemple.co.uk", "C@EXEMPLE.FR",
            "a@xn--caf-dma.fr", "a@exemple.xn--p1ai", "1@1.fr"})
    @DisplayName("U-07 : une adresse juste est acceptée")
    void goodEmails(String email) {
        assertThat(emailFaults(email)).isEmpty();
        assertThat(emailFaults("  " + email + " ")).isEmpty();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {"camille.exemple.fr | NO_AT", "camille | NO_AT", "camille@ | INCOMPLETE", "camille@exemple | INCOMPLETE", "@exemple.fr | INCOMPLETE",
            "camille@exemple. | INCOMPLETE", "camille@exemple.f | INCOMPLETE", "camille@@exemple.fr | INCOMPLETE", "camille@exemple..fr | INCOMPLETE",
            "camille@-exemple.fr | INCOMPLETE", "ca mille@exemple.fr | INCOMPLETE", "a@exemple.fr,b@exemple.fr | INCOMPLETE", "a@exemple.fr;b@exemple.fr | INCOMPLETE",
            "Camille <a@exemple.fr> | INCOMPLETE", "a@exemple.fr?bcc=b@exemple.fr | INCOMPLETE", "a@192.168.1.1 | INCOMPLETE", "é@exemple.fr | INCOMPLETE"})
    @DisplayName("U-07 : une adresse fausse, ou deux adresses, sont refusées avec leur raison")
    void badEmails(String email, Problem problem) {
        assertThat(emailFaults(email)).containsExactly(new Fault(Field.EMAIL, problem, 0));
    }

    @Test
    @DisplayName("SEC-07 : une ligne reste une ligne, et aucun signe de commande n'est gardé")
    void cleanedTexts() {
        var form = form("Camille\r\nBcc: x@exemple.fr", "camille@exemple.fr", "Mon\u0000 entre\u202Eprise", "", "Un\u0000\u0007 texte\u202E\n\n\tà la ligne\u2066");
        assertThat(form.name()).isEqualTo("Camille Bcc: x@exemple.fr");
        assertThat(form.company()).isEqualTo("Mon entreprise");
        assertThat(form.message()).isEqualTo("Un texte\n\n\tà la ligne");
        assertThat(form("Camille", "a@exemple.fr\nBcc: b@exemple.fr", "", "", "Bonjour").faults(PROJECT)).containsExactly(new Fault(Field.EMAIL, Problem.INCOMPLETE, 0));
    }

    @Test
    @Timeout(5)
    @DisplayName("SEC-11 : un texte énorme fait de blancs ou une adresse piégée n'occupent pas le serveur")
    void hugeTextsAreRead() {
        String blanks = " ".repeat(1_000_000);
        assertThatCode(() -> form("a" + blanks + "b", "a" + blanks + "b", blanks, "", "a" + "\u0001 \n".repeat(500_000) + "b").faults(PROJECT)).doesNotThrowAnyException();
        assertThat(emailFaults("a@" + "a-".repeat(125) + "!")).hasSize(1);
        assertThat(emailFaults("a@" + "a.".repeat(125) + "!")).hasSize(1);
    }

    @ParameterizedTest
    @CsvSource({"Nom+1@Exemple.FR, nom@exemple.fr", "nom@exemple.fr, nom@exemple.fr", "+nom@exemple.fr, +nom@exemple.fr", "a.b+c+d@x.fr, a.b@x.fr"})
    @DisplayName("SEC-12 : les majuscules et ce qui suit un « + » mènent à la même boîte")
    void sameMailbox(String email, String mailbox) {
        assertThat(ContactLimits.mailbox(email)).isEqualTo(mailbox);
    }

    @Test
    @DisplayName("SEC-11 : le délai minimal est de trois secondes")
    void fastest() {
        assertThat(ContactDesk.FASTEST).isEqualTo(Duration.ofSeconds(3));
    }
}

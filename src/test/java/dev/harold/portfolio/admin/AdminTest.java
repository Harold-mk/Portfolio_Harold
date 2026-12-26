package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import dev.harold.portfolio.TestClock;
import dev.harold.portfolio.TestDatabase;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.access.AccessLinks;
import dev.harold.portfolio.core.alert.TestMailbox;
import dev.harold.portfolio.core.backup.TestBackupTasks;
import dev.harold.portfolio.core.media.TestImageTool;
import dev.harold.portfolio.core.message.TestMessageTasks;
import java.security.InvalidKeyException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import javax.crypto.spec.SecretKeySpec;
import org.bouncycastle.util.encoders.Base32;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;

/**
 * Le site entier, avec une vraie base et une vraie messagerie d'essai. L'administration répond à 127.0.0.1,
 * le site public à localhost. Chaque test commence sans compte, à la même heure.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {"admin.address=http://127.0.0.1", "files.folder=${test.files:target/test-files}"})
@Import({TestDatabase.class, TestMailbox.class, TestImageTool.class, TestMessageTasks.class, TestBackupTasks.class, AdminTest.Time.class})
abstract class AdminTest {

    static final String EMAIL = "harold@example.com";
    static final String PASSWORD = "une phrase longue pour les essais"; // Mot de passe inventé. betterleaks:allow
    static final String WRONG_PASSWORD = "une autre phrase, qui est fausse"; // Mot de passe inventé. betterleaks:allow

    @TestConfiguration(proxyBeanMethods = false)
    static class Time {

        @Bean
        @Primary
        TestClock testClock() {
            return new TestClock();
        }
    }

    @LocalServerPort
    int port;

    @Autowired
    TestClock clock;

    @Autowired
    JdbcClient database;

    @Autowired
    AccessLinks links;

    @Autowired
    TestMailbox.Inbox inbox;

    @Autowired
    TestMessageTasks.Minute minute;

    @Autowired
    ApplicationEventPublisher events;

    /** La clé reliée au téléphone de Harold, et ses dix codes de secours. */
    byte[] phone;
    List<String> backupCodes;

    @BeforeEach
    void startAgain() {
        clock.reset();
        database.sql("""
                truncate administrator, backup_code, known_device, attempt_counter, access_link, journal, alert_digest, outgoing_email, image, cv,
                         project, skill_domain, skill, skill_project, milestone, page_text, site_setting, article, message, message_digest, contact_sending, contact_acknowledgement,
                         page_change, backup_copy, backup_alert
                """).update();
        // Les catégories, les étiquettes et les objets de départ viennent de la migration : chaque test les retrouve.
        for (String table : List.of("category", "tag", "message_subject")) {
            database.sql("create table if not exists first_" + table + " as select * from " + table).update();
            database.sql("delete from " + table).update();
            database.sql("insert into " + table + " select * from first_" + table).update();
        }
        database.sql("insert into attempt_counter (device_id) values (null)").update();
        inbox.empty();
        // La base vient d'être vidée sans passer par le site : ses pages le suivent.
        events.publishEvent(new SiteChanges.SiteChanged());
    }

    Browser firefox() {
        return new Browser("http://127.0.0.1:" + port, Browser.FIREFOX);
    }

    Browser chrome() {
        return new Browser("http://127.0.0.1:" + port, Browser.CHROME);
    }

    Browser visitor() {
        return new Browser("http://localhost:" + port, Browser.FIREFOX);
    }

    /** Suit les trois écrans du lien, puis laisse passer une demi-minute : le premier code a servi. */
    void createAccount() {
        createAccount(firefox(), EMAIL, PASSWORD);
        inbox.read();
        inbox.empty();
        database.sql("delete from journal").update();
    }

    void createAccount(Browser browser, String email, String password) {
        openLink(browser);
        phone = keyOf(browser.post("/api/setup/password", "email", email, "password", password).json());
        backupCodes = codesOf(browser.post("/api/setup/phone", "code", nextCode()).json());
        assertThat(browser.post("/api/setup/finish").status()).isEqualTo(204);
        clock.advance(Duration.ofSeconds(30));
    }

    void openLink(Browser browser) {
        browser.session();
        assertThat(browser.post("/api/access-link", "token", links.create()).status()).isEqualTo(204);
        assertThat(browser.step()).isEqualTo("ACCESS_LINK");
    }

    /** Une connexion complète. Elle avance l'horloge d'une demi-minute, pour que le code suivant soit neuf. */
    Browser signIn(Browser browser) {
        givePassword(browser);
        assertThat(browser.post("/api/sign-in/code", "code", nextCode()).status()).isEqualTo(204);
        clock.advance(Duration.ofSeconds(30));
        assertThat(browser.step()).isEqualTo("SIGNED_IN");
        return browser;
    }

    void givePassword(Browser browser) {
        browser.session();
        assertThat(browser.post("/api/sign-in/password", "email", EMAIL, "password", PASSWORD).status()).isEqualTo(204);
        assertThat(browser.step()).isEqualTo("CODE");
    }

    Browser.Answer tryPassword(Browser browser, String password) {
        browser.session();
        return browser.post("/api/sign-in/password", "email", EMAIL, "password", password);
    }

    void confirm(Browser browser, String action) {
        assertThat(browser.post("/api/security/confirmation", "action", action, "password", PASSWORD, "code", nextCode()).status()).isEqualTo(204);
        clock.advance(Duration.ofSeconds(30));
    }

    String nextCode() {
        return codeOf(phone);
    }

    String codeOf(byte[] key) {
        try {
            var generator = new TimeBasedOneTimePasswordGenerator();
            return generator.generateOneTimePasswordString(new SecretKeySpec(key, generator.getAlgorithm()), clock.instant());
        } catch (InvalidKeyException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    String wrongCode() {
        return nextCode().equals("123456") ? "654321" : "123456";
    }

    static byte[] keyOf(JsonNode phone) {
        return Base32.decode(phone.path("key").asString().replace(" ", ""));
    }

    static List<String> codesOf(JsonNode view) {
        var codes = new ArrayList<String>();
        view.path("codes").forEach(code -> codes.add(code.asString()));
        assertThat(codes).hasSize(10).doesNotHaveDuplicates().allMatch(code -> code.matches("[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}"));
        return codes;
    }

    List<String> journal() {
        return database.sql("select action from journal order by id").query(String.class).list();
    }
}

package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.access.AccessClosure;
import dev.harold.portfolio.core.journal.JournalAction;
import dev.harold.portfolio.core.media.TestFiles;
import java.time.Duration;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class JournalTests extends AdminTest {

    @Autowired
    private Journal journal;

    @Test
    @DisplayName("SEC-29, R-23 : chaque action laisse sa ligne")
    void everyActionLeavesALine(@Autowired AccessClosure closure) {
        createAccount(firefox(), EMAIL, PASSWORD);
        assertThat(journal()).containsExactly("ACCESS_LINK_CREATED", "ACCESS_RESTORED");
        firefox().post("/api/access-link", "token", "sans jeton de session");
        Browser stranger = chrome();
        stranger.session();
        stranger.post("/api/access-link", "token", "un-jeton-invente");

        Browser harold = signIn(firefox());
        harold.post("/api/sign-out");
        signIn(harold);
        confirm(harold, "PHONE");
        phone = keyOf(harold.post("/api/security/phone").json());
        harold.post("/api/security/phone/link", "code", nextCode());
        clock.advance(Duration.ofSeconds(30));
        assertThat(harold.post("/api/security/confirmation", "action", "BACKUP_CODES", "password", PASSWORD, "backupCode", backupCodes.getFirst()).status()).isEqualTo(204);
        harold.post("/api/security/backup-codes");
        String image = harold.upload("/api/images", "photo.png", TestFiles.image("png", 20, 20)).json().path("id").asString();
        harold.upload("/api/images/" + image + "/file", "autre.png", TestFiles.image("png", 20, 20));
        harold.post("/api/images/" + image + "/delete");
        harold.upload("/api/cv", "cv.pdf", TestFiles.plainPdf());
        var project = harold.post("/api/projects", "content", ProjectForms.minimal("Projet", "Project", "2026-10",
                harold.get("/api/categories").json().get(0).path("id").asString())).json();
        String address = "/api/projects/" + project.path("id").asString();
        harold.post(address + "/publish", "version", 1);
        harold.post(address + "/publish", "version", 2);
        harold.post(address + "/withdraw");
        harold.post(address + "/delete");
        harold.post("/api/categories", "categories", List.of(Map.of("name", ProjectForms.text("Une seule", "Only one"))));
        Answer contact = visitor().get("/fr/contact");
        clock.advance(Duration.ofSeconds(3));
        assertThat(visitor().submit("/fr/contact", ContactForms.JSON, ContactForms.filled(contact)).status()).isEqualTo(200);
        harold.post("/api/messages/" + harold.get("/api/messages").json().path("messages").get(0).path("id").asString() + "/delete");
        confirm(harold, "PASSWORD");
        harold.post("/api/security/password", "password", "encore une longue phrase d'essai");
        assertThat(journal()).containsExactly("ACCESS_LINK_CREATED", "ACCESS_RESTORED", "ACCESS_LINK_REFUSED",
                "SIGNED_IN_FROM_NEW_DEVICE", "SIGNED_OUT", "SIGNED_IN", "PHONE_LINKED", "BACKUP_CODE_USED", "BACKUP_CODES_CREATED",
                "IMAGE_REPLACED", "IMAGE_DELETED", "CV_CHANGED", "CONTENT_PUBLISHED", "CONTENT_UPDATED", "CONTENT_WITHDRAWN", "CONTENT_DELETED", "SETTINGS_CHANGED",
                "MESSAGE_DELETED", "PASSWORD_CHANGED");

        createAccount(firefox(), EMAIL, PASSWORD);
        givePassword(stranger);
        stranger.post("/api/sign-in/code", "code", wrongCode());
        for (int i = 0; i < 6; i++) {
            tryPassword(stranger, WRONG_PASSWORD);
        }
        clock.advance(Duration.ofMinutes(15));
        signIn(firefox());
        Browser forgotten = signIn(firefox());
        clock.advance(Duration.ofMinutes(31));
        forgotten.get("/api/security");
        closure.close();
        tryPassword(firefox(), PASSWORD);

        // Aucune action de la liste n'a été oubliée par ce test.
        assertThat(new HashSet<>(journal())).containsExactlyInAnyOrderElementsOf(Arrays.stream(JournalAction.values()).map(Enum::name).toList());
        assertThat(database.sql("select distinct device from journal where device is not null").query(String.class).list())
                .containsExactlyInAnyOrder("Firefox sous Windows", "Chrome sous Linux");
    }

    @Test
    @DisplayName("SEC-29 : mille essais pendant un blocage tiennent sur une ligne")
    void refusalsShareOneLine() {
        createAccount();
        for (int i = 0; i < 25; i++) {
            tryPassword(chrome(), WRONG_PASSWORD);
        }
        assertThat(journal()).containsExactly("WRONG_CREDENTIALS", "WRONG_CREDENTIALS", "WRONG_CREDENTIALS", "WRONG_CREDENTIALS", "WRONG_CREDENTIALS",
                "ACCESS_BLOCKED", "REFUSED_WHILE_BLOCKED");
        assertThat(database.sql("select times from journal where action = 'REFUSED_WHILE_BLOCKED'").query(Integer.class).single()).isEqualTo(20);
    }

    @Test
    @DisplayName("R-23 : une ligne de plus de 12 mois est effacée, les autres restent")
    void oldLinesDisappear() {
        journal.record(JournalAction.SIGNED_IN, "Firefox sous Windows");
        clock.advance(Duration.ofDays(200));
        journal.record(JournalAction.SIGNED_OUT, "Firefox sous Windows");
        clock.advance(Duration.ofDays(165));
        journal.forgetOldLines();
        assertThat(journal()).containsExactly("SIGNED_IN", "SIGNED_OUT");
        clock.advance(Duration.ofSeconds(1));
        journal.forgetOldLines();
        assertThat(journal()).containsExactly("SIGNED_OUT");
    }
}

package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.alert.TestMailbox.Email;
import dev.harold.portfolio.core.backup.TestBackupTasks;
import dev.harold.portfolio.core.media.FilesDisk;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** U-15 et SEC-30 : ce que Harold apprend de ses copies. tools/backup/ essaie les copies elles-mêmes. */
class BackupTests extends AdminTest {

    private static final int FREE = 20_000;
    private static final int DISK = 40;

    @Autowired
    private TestBackupTasks.Watch watch;

    @Autowired
    private FilesDisk realDisk;

    @BeforeEach
    void account() {
        createAccount();
        database.sql("update backup_start set at = :now").param("now", Dates.toDatabase(clock.instant())).update();
    }

    private void copySucceeds(int megabytes) {
        database.sql("insert into backup_copy (finished_at, weight) values (:now, :weight)")
                .param("now", Dates.toDatabase(clock.instant())).param("weight", megabytes * 1_000_000L).update();
    }

    private List<String> emailsAfter(Duration wait, long freeMegabytes) {
        clock.advance(wait);
        inbox.empty();
        watch.check(freeMegabytes, DISK);
        List<Email> emails = inbox.read();
        assertThat(emails).allSatisfy(email -> {
            assertThat(email.recipients()).containsExactly(EMAIL);
            assertThat(email.text() + email.html()).doesNotContainIgnoringCase("href", "http://", "https://", "www.");
        });
        return emails.stream().map(email -> email.subject() + ". " + email.text().replace('\u00a0', ' ').replaceAll("\\s+", " ").strip()).toList();
    }

    @Test
    @DisplayName("SEC-30 : 26 heures sans copie réussie donnent un e-mail, puis un rappel par jour, jusqu'à la prochaine copie")
    void missedCopy() {
        copySucceeds(12);
        assertThat(emailsAfter(Duration.ofHours(26).minusSeconds(1), FREE)).isEmpty();
        assertThat(emailsAfter(Duration.ofSeconds(1), FREE)).containsExactly("Sauvegarde manquée. Aucune copie n’a réussi depuis le 25 décembre à 14 h 05. "
                + "Le site fonctionne, mais une panne ferait perdre ce qui a changé depuis. "
                + "Le journal de la sauvegarde, sur le serveur, en donne la raison. Un rappel part chaque jour jusqu’à la prochaine copie.");
        assertThat(emailsAfter(Duration.ofHours(23), FREE)).isEmpty();
        assertThat(emailsAfter(Duration.ofHours(1), FREE)).hasSize(1);
        copySucceeds(12);
        assertThat(emailsAfter(Duration.ofHours(25), FREE)).isEmpty();
        // Une nouvelle panne prévient aussitôt, sans attendre le jour du dernier rappel.
        assertThat(emailsAfter(Duration.ofHours(1), FREE)).hasSize(1);
    }

    @Test
    @DisplayName("SEC-30 : une copie qui n'arrive jamais manque aussi")
    void neverCopied() {
        assertThat(emailsAfter(Duration.ofHours(25), FREE)).isEmpty();
        assertThat(emailsAfter(Duration.ofHours(1), FREE)).singleElement().asString().startsWith("Sauvegarde manquée. Aucune copie n’a encore réussi.");
    }

    @Test
    @DisplayName("SEC-30 : moins de 10 % de place sur le disque donne un e-mail, puis un rappel par jour")
    void fullDisk() {
        copySucceeds(12);
        assertThat(emailsAfter(Duration.ZERO, 4_000)).isEmpty();
        assertThat(emailsAfter(Duration.ZERO, 3_999)).containsExactly("Disque presque plein. Il reste 3 Go sur 40 au serveur. "
                + "Quand il est plein, le site ne reçoit plus de message et ne garde plus vos textes. "
                + "Supprimez les images inutilisées dans Médias, ou agrandissez le disque. Un rappel part chaque jour tant que la place manque.");
        assertThat(emailsAfter(Duration.ofHours(12), 800)).isEmpty();
        assertThat(emailsAfter(Duration.ofHours(12), 800)).singleElement().asString().contains("Il reste 800 Mo sur 40 Go au serveur.");
        assertThat(emailsAfter(Duration.ofMinutes(5), FREE)).isEmpty();
        assertThat(realDisk.space().total()).isGreaterThan(realDisk.space().free()).isPositive();
    }

    @Test
    @DisplayName("SEC-30 : une copie de plus de 300 Mo donne un seul e-mail")
    void heavyCopy() {
        copySucceeds(300);
        assertThat(emailsAfter(Duration.ZERO, FREE)).isEmpty();
        clock.advance(Duration.ofDays(1));
        copySucceeds(305);
        assertThat(emailsAfter(Duration.ZERO, FREE)).containsExactly("Vos sauvegardes grossissent. La copie de cette nuit pèse 305 Mo. "
                + "Au-delà de 330 Mo, trente copies dépassent les 10 Go gratuits de Cloudflare. "
                + "Supprimez les images inutilisées dans Médias, ou acceptez de payer la place en plus.");
        for (int night = 0; night < 3; night++) {
            clock.advance(Duration.ofDays(1));
            copySucceeds(306);
            assertThat(emailsAfter(Duration.ZERO, FREE)).isEmpty();
        }
    }

    @Test
    @DisplayName("U-15 : Réglages donne la dernière copie, son poids et si elle manque")
    void lastCopy() {
        Browser harold = signIn(firefox());
        assertThat(harold.get("/api/backup").body()).isEqualTo("{\"finishedAt\":null,\"weight\":0,\"missed\":false}");
        copySucceeds(12);
        String finishedAt = clock.instant().toString();
        assertThat(harold.get("/api/backup").body()).isEqualTo("{\"finishedAt\":\"" + finishedAt + "\",\"weight\":12000000,\"missed\":false}");
        clock.advance(Duration.ofHours(27));
        assertThat(signIn(firefox()).get("/api/backup").body()).contains("\"missed\":true");
    }
}

package dev.harold.portfolio.core.backup;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.access.AccountEmail;
import dev.harold.portfolio.core.alert.Mailbox;
import dev.harold.portfolio.core.alert.OutgoingEmail;
import dev.harold.portfolio.core.media.FilesDisk;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** SEC-30 : une copie manquée, un disque presque plein ou des copies trop lourdes. Comme les autres, ces alertes n'ont jamais de lien. */
@Component
@Transactional
class BackupAlerts {

    static final Duration REMINDER = Duration.ofDays(1);
    static final long HEAVY = 300_000_000;
    private static final long LEAST_FREE_PERCENT = 10;
    private static final long GIGABYTE = 1_000_000_000;
    private static final long MEGABYTE = 1_000_000;

    private enum Kind { MISSED, DISK, HEAVY }

    private final Backups backups;
    private final FilesDisk disk;
    private final AccountEmail account;
    private final Mailbox mailbox;
    private final JdbcClient database;
    private final Clock clock;

    BackupAlerts(Backups backups, FilesDisk disk, AccountEmail account, Mailbox mailbox, JdbcClient database, Clock clock) {
        this.backups = backups;
        this.disk = disk;
        this.account = account;
        this.mailbox = mailbox;
        this.database = database;
        this.clock = clock;
    }

    void check() {
        account.find().ifPresent(recipient -> {
            Backups.Status copy = backups.status();
            if (isDue(Kind.MISSED, copy.missed())) {
                mailbox.put(OutgoingEmail.alert(recipient, "Sauvegarde manquée",
                        (copy.finishedAt() == null
                                ? "Aucune copie n’a encore réussi. Le site fonctionne, mais une panne ferait perdre tout ce qu’il contient."
                                : "Aucune copie n’a réussi depuis le " + Dates.dayAndTime(copy.finishedAt())
                                        + ". Le site fonctionne, mais une panne ferait perdre ce qui a changé depuis."),
                        "Le journal de la sauvegarde, sur le serveur, en donne la raison. Un rappel part chaque jour jusqu’à la prochaine copie."));
            }
            FilesDisk.Space space = disk.space();
            if (isDue(Kind.DISK, space.free() * 100 < space.total() * LEAST_FREE_PERCENT)) {
                mailbox.put(OutgoingEmail.alert(recipient, "Disque presque plein",
                        "Il reste " + left(space) + " au serveur. Quand il est plein, le site ne reçoit plus de message et ne garde plus vos textes.",
                        "Supprimez les images inutilisées dans Médias, ou agrandissez le disque. Un rappel part chaque jour tant que la place manque."));
            }
            if (isDue(Kind.HEAVY, copy.weight() > HEAVY)) {
                mailbox.put(OutgoingEmail.alert(recipient, "Vos sauvegardes grossissent",
                        "La copie de cette nuit pèse " + copy.weight() / MEGABYTE
                                + "\u00a0Mo. Au-delà de 330\u00a0Mo, trente copies dépassent les 10\u00a0Go gratuits de Cloudflare.",
                        "Supprimez les images inutilisées dans Médias, ou acceptez de payer la place en plus."));
            }
        });
    }

    /** Vrai quand un e-mail doit partir : au début du problème, puis chaque jour. Le poids des copies ne se rappelle pas. */
    private boolean isDue(Kind kind, boolean isWrong) {
        if (!isWrong) {
            database.sql("delete from backup_alert where kind = :kind").param("kind", kind.name()).update();
            return false;
        }
        Instant now = clock.instant();
        return database.sql("""
                        insert into backup_alert as alert (kind, sent_at) values (:kind, :now)
                        on conflict (kind) do update set sent_at = :now where alert.sent_at <= :before
                        """)
                .param("kind", kind.name())
                .param("now", Dates.toDatabase(now))
                .param("before", Dates.toDatabase(kind == Kind.HEAVY ? Instant.EPOCH : now.minus(REMINDER)))
                .update() == 1;
    }

    /** « 4 Go sur 40 », ou « 800 Mo sur 40 Go ». */
    private static String left(FilesDisk.Space space) {
        return space.free() >= GIGABYTE
                ? space.free() / GIGABYTE + "\u00a0Go sur " + space.total() / GIGABYTE
                : space.free() / MEGABYTE + "\u00a0Mo sur " + space.total() / GIGABYTE + "\u00a0Go";
    }
}

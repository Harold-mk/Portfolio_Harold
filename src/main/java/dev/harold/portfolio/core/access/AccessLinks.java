package dev.harold.portfolio.core.access;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.access.AccessSecrets.HashedPassword;
import dev.harold.portfolio.core.alert.SecurityAlerts;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** SEC-06 : le lien affiché par la commande du serveur, pour le premier accès et pour un accès perdu. */
@Service
@Transactional
public class AccessLinks {

    public static final Duration VALID_FOR = Duration.ofMinutes(15);

    private final JdbcClient database;
    private final Administrators administrators;
    private final KnownDevices devices;
    private final AttemptCounter counter;
    private final Journal journal;
    private final SecurityAlerts alerts;
    private final Clock clock;

    AccessLinks(JdbcClient database, Administrators administrators, KnownDevices devices, AttemptCounter counter, Journal journal,
                SecurityAlerts alerts, Clock clock) {
        this.database = database;
        this.administrators = administrators;
        this.devices = devices;
        this.counter = counter;
        this.journal = journal;
        this.alerts = alerts;
        this.clock = clock;
    }

    /** @return le jeton du lien. Un lien demandé plus tôt ne marche plus */
    public String create() {
        String token = Digests.newToken();
        database.sql("""
                        insert into access_link (token_digest, expires_at) values (:digest, :end)
                        on conflict (id) do update set token_digest = excluded.token_digest, expires_at = excluded.expires_at
                        """)
                .param("digest", Digests.sha256(token))
                .param("end", Dates.toDatabase(clock.instant().plus(VALID_FOR)))
                .update();
        journal.record(JournalAction.ACCESS_LINK_CREATED, null);
        return token;
    }

    /** Ouvre un lien. Il disparaît aussitôt : il ne sert qu'une fois. */
    public boolean open(String token, Visitor visitor) {
        boolean opened = database.sql("delete from access_link where token_digest = :digest and expires_at > :now")
                .param("digest", Digests.sha256(token))
                .param("now", Dates.toDatabase(clock.instant()))
                .update() == 1;
        if (!opened) {
            journal.recordAgain(JournalAction.ACCESS_LINK_REFUSED, visitor.deviceName(), clock.instant().minus(VALID_FOR));
        }
        return opened;
    }

    /** Le dernier écran du lien : tout change ici, d'un seul coup. Les sessions se ferment et les appareils sont oubliés. */
    public void restore(String email, HashedPassword password, AppKey key, long codeStep, BackupCodes codes, Visitor visitor) {
        Optional<String> former = administrators.find().map(Administrator::email);
        administrators.replace(email, password.hash(), key, codeStep);
        administrators.replaceBackupCodes(codes.hashes());
        devices.forgetAll();
        counter.clearUnknownDevices();
        journal.record(JournalAction.ACCESS_RESTORED, visitor.deviceName());
        // Si l'adresse a changé, l'ancienne est prévenue aussi : un changement volé se verrait.
        List<String> recipients = Stream.concat(Stream.of(email), former.stream()).distinct().toList();
        alerts.accessRestored(recipients, former.isEmpty(), visitor.deviceName());
    }
}

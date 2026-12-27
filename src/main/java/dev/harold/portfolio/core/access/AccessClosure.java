package dev.harold.portfolio.core.access;

import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** SEC-32 : ferme l'administration en cas d'incident. Le site public reste ouvert. Un nouvel accès (SEC-06) la rouvre. */
@Service
@Transactional
public class AccessClosure {

    private final JdbcClient database;
    private final Administrators administrators;
    private final KnownDevices devices;
    private final Journal journal;

    AccessClosure(JdbcClient database, Administrators administrators, KnownDevices devices, Journal journal) {
        this.database = database;
        this.administrators = administrators;
        this.devices = devices;
        this.journal = journal;
    }

    /** Coupe les sessions, refuse toute connexion et annule un lien d'accès qui n'a pas servi. */
    public void close() {
        administrators.close();
        devices.forgetAll();
        database.sql("delete from access_link").update();
        journal.record(JournalAction.ACCESS_CLOSED, null);
    }
}

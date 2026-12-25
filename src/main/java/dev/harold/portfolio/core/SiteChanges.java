package dev.harold.portfolio.core;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Retient que le site a changé, pour que ses pages soient préparées de nouveau (R-08). */
@Service
public class SiteChanges {

    /** Le site public l'écoute : la logique métier n'a pas à le connaître. */
    public record SiteChanged() {
    }

    private final JdbcClient database;
    private final ApplicationEventPublisher events;

    SiteChanges(JdbcClient database, ApplicationEventPublisher events) {
        this.database = database;
        this.events = events;
    }

    /** À appeler en dernier, dans la même transaction que le changement. */
    @Transactional
    public void record() {
        database.sql("update site_change set number = number + 1").update();
        events.publishEvent(new SiteChanged());
    }

    /** Augmente à chaque changement, même fait par une commande lancée à part. */
    public long count() {
        return database.sql("select number from site_change").query(Long.class).single();
    }
}

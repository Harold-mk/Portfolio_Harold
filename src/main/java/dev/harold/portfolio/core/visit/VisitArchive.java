package dev.harold.portfolio.core.visit;

import dev.harold.portfolio.core.Dates;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.Period;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.stereotype.Component;

/** Les visites gardées par Umami, dans sa propre base. */
@Component
public class VisitArchive {

    /** R-26 : la durée la plus longue que conseille la CNIL. La politique de confidentialité la donne. */
    public static final Period KEPT = Period.ofMonths(25);

    private final JdbcClient database;
    private final Clock clock;

    VisitArchive(VisitProperties properties, Clock clock) {
        // Une connexion par nettoyage : cette base ne sert au site qu'une fois par jour.
        this.database = properties.databaseUrl().isEmpty() ? null
                : JdbcClient.create(new DriverManagerDataSource(properties.databaseUrl(), properties.databaseUser(), properties.databasePassword()));
        this.clock = clock;
    }

    /** @return le nombre de pages vues effacées */
    int forgetOld() {
        if (database == null) {
            return 0;
        }
        OffsetDateTime limit = Dates.toDatabase(clock.instant().atZone(Dates.PARIS).minus(KEPT).toInstant());
        int pages = database.sql("delete from website_event where created_at <= :limit").param("limit", limit).update();
        // Un visiteur part avec sa dernière page. L'empreinte change chaque jour : ses pages ont toutes le même âge, à un jour près.
        database.sql("""
                        delete from session
                         where created_at <= :limit
                           and not exists (select 1 from website_event where website_event.session_id = session.session_id)
                        """)
                .param("limit", limit)
                .update();
        return pages;
    }
}

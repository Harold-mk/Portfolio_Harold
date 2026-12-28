package dev.harold.portfolio.core.visit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.harold.portfolio.TestClock;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** La base d'Umami, avec ses vraies tables et le vrai setup.sql du projet. */
class VisitArchiveTests {

    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18.7-alpine").withEnv("POSTGRES_HOST_AUTH_METHOD", "trust");
    private static JdbcClient umami;

    private final TestClock clock = new TestClock();
    private final VisitArchive archive = new VisitArchive(new VisitProperties("", POSTGRES.getJdbcUrl(), "site", ""), clock);

    @BeforeAll
    static void start() throws Exception {
        POSTGRES.start();
        umami = JdbcClient.create(new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()));
        umami.sql(new ClassPathResource("umami/schema.sql").getContentAsString(java.nio.charset.StandardCharsets.UTF_8)).update();
        // La base crée ce compte limité à son démarrage (database/accounts.sql). setup.sql lui donne ses droits.
        umami.sql("create role site login").update();
        umami.sql("insert into \"user\" (user_id, username, password, role) values (:id, 'admin', 'connu de tous', 'admin')").param("id", UUID.randomUUID()).update();
        prepare();
    }

    @AfterAll
    static void stop() {
        POSTGRES.stop();
    }

    private static void prepare() throws Exception {
        String[] parts = Files.readString(Path.of("umami/setup.sql")).split("(?m)^-- étape .*$");
        for (String step : Arrays.copyOfRange(parts, 1, parts.length)) {
            umami.sql(step).update();
        }
    }

    @BeforeEach
    void empty() {
        umami.sql("delete from website_event").update();
        umami.sql("delete from session").update();
    }

    /** Une page vue, avec tout ce qu'Umami sait écrire. */
    private void visit(UUID session, String page, OffsetDateTime at) {
        umami.sql("""
                        insert into session (session_id, website_id, browser, os, device, screen, language, country, region, city, created_at, distinct_id)
                        values (:session, :website, 'firefox', 'Windows 10', 'desktop', '1920x1080', 'fr-FR', 'FR', 'FR-HDF', 'Lille', :at, 'quelqu’un')
                        on conflict do nothing
                        """)
                .param("session", session).param("website", UUID.fromString(Visits.WEBSITE)).param("at", at).update();
        umami.sql("""
                        insert into website_event (event_id, website_id, session_id, visit_id, created_at, url_path, url_query, referrer_path, referrer_query, referrer_domain, page_title)
                        values (gen_random_uuid(), :website, :session, gen_random_uuid(), :at, :page, 'nom=secret', '/profil', 'q=secret', 'linkedin.com', 'Un titre')
                        """)
                .param("session", session).param("website", UUID.fromString(Visits.WEBSITE)).param("at", at).param("page", page).update();
    }

    private static int count(String table) {
        return umami.sql("select count(*) from " + table).query(Integer.class).single();
    }

    @Test
    @DisplayName("R-24 : la base d'Umami ne garde que le pays, la page et le site d'origine")
    void onlyWhatIsAnnounced() {
        visit(UUID.randomUUID(), "/fr/blog", OffsetDateTime.now(ZoneOffset.UTC));
        var session = umami.sql("select * from session").query().singleRow();
        session.values().removeIf(java.util.Objects::isNull);
        assertThat(session).containsOnlyKeys("session_id", "website_id", "country", "created_at").containsEntry("country", "FR");
        var event = umami.sql("select * from website_event").query().singleRow();
        event.values().removeIf(java.util.Objects::isNull);
        assertThat(event).containsOnlyKeys("event_id", "website_id", "session_id", "visit_id", "created_at", "url_path", "referrer_domain", "event_type");
    }

    @Test
    @DisplayName("R-26 : une visite est gardée 25 mois, puis effacée avec son visiteur")
    void twentyFiveMonths() {
        var now = clock.instant().atOffset(ZoneOffset.UTC);
        visit(UUID.randomUUID(), "/fr", now);
        clock.advance(Duration.between(now, now.plusMonths(25).minusDays(1)));
        assertThat(archive.forgetOld()).isZero();
        assertThat(List.of(count("website_event"), count("session"))).containsExactly(1, 1);

        visit(UUID.randomUUID(), "/fr/blog", clock.instant().atOffset(ZoneOffset.UTC));
        clock.advance(Duration.ofDays(1));
        assertThat(archive.forgetOld()).isEqualTo(1);
        assertThat(umami.sql("select url_path from website_event").query(String.class).list()).containsExactly("/fr/blog");
        assertThat(count("session")).isEqualTo(1);
    }

    @Test
    @DisplayName("SEC-19 : le site lit et efface les visites, et ne peut rien d'autre dans cette base")
    void leastRights() {
        var site = JdbcClient.create(new DriverManagerDataSource(POSTGRES.getJdbcUrl(), "site", ""));
        assertThat(site.sql("select count(*) from session").query(Integer.class).single()).isZero();
        for (String refused : List.of("select * from \"user\"", "delete from website", "update website_event set url_path = '/'", "delete from share", "create table essai (id int)")) {
            assertThatThrownBy(() -> site.sql(refused).update()).as(refused).hasStackTraceContaining("permission denied");
        }
    }

    @Test
    @DisplayName("Fiche 8 : la préparation se refait à chaque démarrage, sans doublon, et le mot de passe connu d'Umami ne sert plus")
    void preparationCanRunAgain() throws Exception {
        prepare();
        assertThat(List.of(count("website"), count("share"))).containsExactly(1, 1);
        assertThat(umami.sql("select password from \"user\"").query(String.class).single()).isEqualTo("aucun");
    }
}

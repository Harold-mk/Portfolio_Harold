package dev.harold.portfolio;

import static org.assertj.core.api.Assertions.assertThat;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(TestDatabase.class)
class DatabaseMigrationTests {

    @Autowired
    private Flyway flyway;

    @Autowired
    private JdbcClient database;

    @Test
    @DisplayName("Base de données : créée depuis zéro, puis mise à jour sans rien perdre")
    void createsThenUpdatesTheDatabase() {
        // Au démarrage, l'application a appliqué tous les fichiers sur une base vide.
        assertThat(flyway.info().applied()).isNotEmpty().allMatch(migration -> migration.getVersion() != null);
        assertThat(flyway.info().pending()).isEmpty();
        int before = flyway.info().applied().length;

        // Un fichier plus récent arrive : lui seul est appliqué.
        Flyway withUpdate = Flyway.configure()
                .configuration(flyway.getConfiguration())
                .locations("classpath:db/migration", "classpath:db/update")
                .load();
        assertThat(withUpdate.migrate().migrationsExecuted).isEqualTo(1);
        assertThat(withUpdate.info().applied()).hasSize(before + 1);
        assertThat(database.sql("select label from update_check").query(String.class).single()).isEqualTo("mise à jour");

        // Relancer ne change rien.
        assertThat(withUpdate.migrate().migrationsExecuted).isZero();
    }
}

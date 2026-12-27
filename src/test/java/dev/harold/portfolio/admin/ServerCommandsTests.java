package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.TestDatabase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;

/** Une commande lancée sur le serveur démarre l'application sans son site web, comme dans PortfolioApplication. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE, properties = {"regular-tasks=false", "files.folder=${test.files:target/test-files}"})
@Import(TestDatabase.class)
class ServerCommandsTests {

    @Autowired
    private ApplicationContext application;

    @Test
    @DisplayName("SEC-06 : les commandes démarrent sans le site web")
    void commandsStartWithoutTheWebsite() {
        assertThat(application.getBean(AccessLinkCommand.class)).isNotNull();
        assertThat(application.getBean(CloseAdministrationCommand.class)).isNotNull();
        assertThat(application.getBean(LoadTextsCommand.class)).isNotNull();
    }
}

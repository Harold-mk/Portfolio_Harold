package dev.harold.portfolio.publicsite;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(controllers = PublicSiteController.class, properties = "site.show-components=true")
@Import(PublicSiteConfiguration.class)
class ComponentsPageTests {

    @Autowired
    private MockMvc site;

    @ParameterizedTest
    @DisplayName("Fiche 1 : la page des composants s'affiche sur l'ordinateur de développement")
    @ValueSource(strings = {"/fr/composants", "/en/components"})
    void componentsPageIsShownWhenEnabled(String path) throws Exception {
        site.perform(get(path))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("noindex")))
                .andExpect(content().string(not(containsString("??"))));
    }
}

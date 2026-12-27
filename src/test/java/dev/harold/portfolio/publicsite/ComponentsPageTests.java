package dev.harold.portfolio.publicsite;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.media.CurriculumVitae;
import dev.harold.portfolio.core.media.Images;
import dev.harold.portfolio.core.message.ContactDesk;
import dev.harold.portfolio.core.message.MessageSubjects;
import dev.harold.portfolio.core.page.Pages;
import dev.harold.portfolio.core.profile.Milestones;
import dev.harold.portfolio.core.profile.Skills;
import dev.harold.portfolio.core.settings.SiteSettings;
import java.time.Clock;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(controllers = PublicSiteController.class, properties = "site.show-components=true")
@Import({PublicSiteConfiguration.class, PageFrame.class, PublicPages.class, SitePages.class, Career.class, PreparedPages.class, MessagePages.class, AssetLinks.class})
class ComponentsPageTests {

    @Autowired
    private MockMvc site;

    @MockitoBean
    private Clock clock;

    @MockitoBean
    private ProjectPages projects;

    @MockitoBean
    private ArticlePages articles;

    @MockitoBean
    private Pages pages;

    @MockitoBean
    private SiteSettings settings;

    @MockitoBean
    private Images images;

    @MockitoBean
    private CurriculumVitae cv;

    @MockitoBean
    private Skills skills;

    @MockitoBean
    private Milestones milestones;

    @MockitoBean
    private ShareImages shareImages;

    @MockitoBean
    private SiteChanges changes;

    @MockitoBean
    private MessageSubjects subjects;

    @MockitoBean
    private ContactDesk desk;

    @MockitoBean
    private SiteMap map;

    @Autowired
    private PreparedPages prepared;

    @BeforeEach
    void nothingIsWrittenYet() {
        when(articles.blog(any(), any(), any(), any())).thenAnswer(asked -> new BlogPage(asked.getArgument(0), asked.getArgument(1), List.of(), null, List.of()));
        when(settings.get(any())).thenReturn("");
        prepared.prepare();
    }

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

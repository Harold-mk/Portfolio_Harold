package dev.harold.portfolio.publicsite;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.harold.portfolio.core.Language;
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
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(PublicSiteController.class)
@Import({PublicSiteConfiguration.class, PageFrame.class, PublicPages.class, SitePages.class, Career.class, PreparedPages.class, MessagePages.class, AssetLinks.class})
class PublicSiteTests {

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
        when(desk.newMark()).thenReturn("m".repeat(ContactDesk.MARK_LENGTH));
        prepared.prepare();
    }

    static Stream<Arguments> publishedPages() {
        return Arrays.stream(SitePage.values())
                .filter(page -> page != SitePage.COMPONENTS)
                .flatMap(page -> Arrays.stream(Language.values()).map(language -> Arguments.of(page, language)));
    }

    @ParameterizedTest(name = "{0} en {1}")
    @DisplayName("Q-01, V-01 : chaque page existe sous /fr et sous /en, dans sa langue")
    @MethodSource("publishedPages")
    void everyPageExistsInBothLanguages(SitePage page, Language language) throws Exception {
        String path = page.path(language);
        assertThat(path).startsWith("/" + language.code());

        site.perform(get(path))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("<html lang=\"" + language.code() + "\"")))
                // Une clé absente s'afficherait entre points d'interrogation.
                .andExpect(content().string(not(containsString("??"))))
                // U-02 : le bouton de langue mène à la même page.
                .andExpect(content().string(containsString("href=\"" + page.path(language.other()) + "\" hreflang=\"" + language.other().code() + "\"")));
    }

    @ParameterizedTest(name = "« {0} » propose {1}")
    @DisplayName("R-01 : l'adresse principale propose la langue du navigateur, l'anglais sinon")
    @CsvSource(delimiter = '|', textBlock = """
            fr-FR,fr;q=0.9 | /fr
            en-US,en;q=0.9 | /en
            de-DE,de;q=0.9 | /en
            """)
    void entryFollowsTheBrowser(String acceptLanguage, String expected) throws Exception {
        site.perform(get("/").header("Accept-Language", acceptLanguage))
                .andExpect(status().isOk())
                .andExpect(header().string("Vary", containsString("Accept-Language")))
                .andExpect(content().string(containsString("url=" + expected + "\"")));
    }

    @Test
    @DisplayName("V-01 : une adresse inconnue, ou écrite dans l'autre langue, est refusée")
    void unknownAddressesAreNotFound() throws Exception {
        for (String path : new String[] {"/de", "/fr/inconnue", "/fr/about", "/en/a-propos"}) {
            site.perform(get(path)).andExpect(status().isNotFound());
        }
    }

    @Test
    @DisplayName("V-01 : une barre oblique en trop mène à la bonne adresse")
    void trailingSlashIsRedirected() throws Exception {
        site.perform(get("/fr/contact/")).andExpect(status().isPermanentRedirect()).andExpect(redirectedUrl("/fr/contact"));
    }

    @Test
    @DisplayName("Fiche 1 : la page des composants est absente du site en ligne")
    void componentsPageIsHiddenByDefault() throws Exception {
        site.perform(get("/fr/composants")).andExpect(status().isNotFound());
        site.perform(get("/en/components")).andExpect(status().isNotFound());
    }
}

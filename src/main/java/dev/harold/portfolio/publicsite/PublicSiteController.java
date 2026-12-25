package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.page.EditablePage;
import dev.harold.portfolio.core.page.PageContent;
import dev.harold.portfolio.core.page.Pages;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Optional;
import org.springframework.context.MessageSource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.server.ResponseStatusException;

@Controller
class PublicSiteController {

    private final SiteProperties properties;
    private final PageFrame frame;
    private final ProjectPages projects;
    private final Pages pages;
    private final MessageSource texts;

    PublicSiteController(SiteProperties properties, PageFrame frame, ProjectPages projects, Pages pages, MessageSource texts) {
        this.properties = properties;
        this.frame = frame;
        this.projects = projects;
        this.pages = pages;
        this.texts = texts;
    }

    /**
     * R-01 : l'adresse principale mène à /fr ou à /en. Le serveur propose la langue du navigateur.
     * Un script reprend d'abord le choix du visiteur, que le serveur ne voit pas : il reste dans son navigateur.
     */
    @GetMapping("/")
    String entry(@RequestHeader(name = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage,
                 HttpServletResponse response, Model model) {
        response.addHeader(HttpHeaders.VARY, HttpHeaders.ACCEPT_LANGUAGE);
        stayFresh(response);
        model.addAttribute("language", Language.preferredBy(acceptLanguage));
        return "entry";
    }

    @GetMapping({"/{code:fr|en}", "/{code:fr|en}/{slug}"})
    String page(@PathVariable String code, @PathVariable(required = false) String slug, HttpServletResponse response, Model model) {
        Language language = Language.fromCode(code).orElseThrow(PublicSiteController::notFound);
        SitePage page = SitePage.find(language, slug == null ? "" : slug)
                .filter(this::isVisible)
                .orElseThrow(PublicSiteController::notFound);

        String name = texts.getMessage(page.messageKey(), null, language.locale());
        Optional<PageContent> written = page.written().flatMap(pages::online);
        frame.fill(model, language, page, written
                .map(content -> new PageFrame.Head(content.text(EditablePage.GOOGLE_TITLE).in(language), content.text(EditablePage.GOOGLE_DESCRIPTION).in(language),
                        page.paths()))
                .orElseGet(() -> new PageFrame.Head(frame.signed(name, language), null, page.paths())));
        model.addAttribute("heading", written.map(content -> Words.of(content.text(EditablePage.TITLE), language).text()).orElse(name));
        stayFresh(response);
        return page == SitePage.COMPONENTS ? "pages/components" : "pages/title-only";
    }

    /** P-06 : la fiche d'un projet, sous la page Réalisations. */
    @GetMapping("/{code:fr|en}/{section}/{slug}")
    String project(@PathVariable String code, @PathVariable String section, @PathVariable String slug, HttpServletResponse response, Model model) {
        Language language = Language.fromCode(code).orElseThrow(PublicSiteController::notFound);
        if (SitePage.find(language, section).filter(page -> page == SitePage.WORK).isEmpty() || !projects.showOnline(model, language, slug)) {
            throw notFound();
        }
        stayFresh(response);
        return ProjectPages.VIEW;
    }

    /** Un contenu modifié ou retiré change aussitôt pour tous (R-19, V-13). */
    private static void stayFresh(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noCache().getHeaderValue());
    }

    private boolean isVisible(SitePage page) {
        return page != SitePage.COMPONENTS || properties.showComponents();
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}

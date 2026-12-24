package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import jakarta.servlet.http.HttpServletResponse;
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

    PublicSiteController(SiteProperties properties) {
        this.properties = properties;
    }

    /**
     * R-01 : l'adresse principale mène à /fr ou à /en. Le serveur propose la langue du navigateur.
     * Un script reprend d'abord le choix du visiteur, que le serveur ne voit pas : il reste dans son navigateur.
     */
    @GetMapping("/")
    String entry(@RequestHeader(name = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage,
                 HttpServletResponse response, Model model) {
        response.addHeader(HttpHeaders.VARY, HttpHeaders.ACCEPT_LANGUAGE);
        response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noCache().getHeaderValue());
        model.addAttribute("language", Language.preferredBy(acceptLanguage));
        return "entry";
    }

    @GetMapping({"/{code:fr|en}", "/{code:fr|en}/{slug}"})
    String page(@PathVariable String code, @PathVariable(required = false) String slug, Model model) {
        Language language = Language.fromCode(code).orElseThrow(PublicSiteController::notFound);
        SitePage page = SitePage.find(language, slug == null ? "" : slug)
                .filter(this::isVisible)
                .orElseThrow(PublicSiteController::notFound);

        model.addAttribute("language", language);
        model.addAttribute("page", page);
        model.addAttribute("menu", SitePage.MENU);
        model.addAttribute("links", properties.links());
        return page == SitePage.COMPONENTS ? "pages/components" : "pages/title-only";
    }

    private boolean isVisible(SitePage page) {
        return page != SitePage.COMPONENTS || properties.showComponents();
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}

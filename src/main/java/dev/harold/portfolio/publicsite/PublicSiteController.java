package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.message.ContactDesk;
import dev.harold.portfolio.publicsite.PreparedPages.PreparedPage;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.server.ResponseStatusException;

@Controller
@ConditionalOnWebApplication
class PublicSiteController {

    private static final MediaType HTML = new MediaType(MediaType.TEXT_HTML, StandardCharsets.UTF_8);
    /** Un contenu modifié ou retiré change aussitôt pour tous (R-19, V-13) : le navigateur demande s'il a la bonne version. */
    private static final CacheControl FRESH = CacheControl.noCache();

    private final PreparedPages pages;
    private final ContactDesk desk;

    PublicSiteController(PreparedPages pages, ContactDesk desk) {
        this.pages = pages;
        this.desk = desk;
    }

    /**
     * R-01 : l'adresse principale mène à /fr ou à /en. Le serveur propose la langue du navigateur.
     * Un script reprend d'abord le choix du visiteur, que le serveur ne voit pas : il reste dans son navigateur.
     */
    @GetMapping("/")
    String entry(@RequestHeader(name = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage,
                 HttpServletResponse response, Model model) {
        response.addHeader(HttpHeaders.VARY, HttpHeaders.ACCEPT_LANGUAGE);
        response.setHeader(HttpHeaders.CACHE_CONTROL, FRESH.getHeaderValue());
        model.addAttribute("language", Language.preferredBy(acceptLanguage));
        return "entry";
    }

    /** R-08 : la page est déjà prête. Un brouillon, un contenu retiré et une adresse inventée répondent pareil (SEC-13). */
    @GetMapping({"/{language:fr|en}", "/{language:fr|en}/{page}", "/{language:fr|en}/{page}/{project}"})
    ResponseEntity<byte[]> page(HttpServletRequest request) {
        PreparedPage page = pages.find(request.getRequestURI()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (page.isMarked()) {
            // Cette page n'est que pour ce visiteur. Son navigateur peut la garder : en y revenant, il retrouve ce qu'il a écrit.
            return ResponseEntity.ok().contentType(HTML).cacheControl(CacheControl.noCache().cachePrivate()).body(page.marked(desk.newMark()));
        }
        return ResponseEntity.ok().contentType(HTML).cacheControl(FRESH).eTag(page.etag()).body(page.html());
    }
}

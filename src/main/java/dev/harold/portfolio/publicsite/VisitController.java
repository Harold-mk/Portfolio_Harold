package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.visit.Visits;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;

/** Reçoit une page vue du script du site, et la confie à la mesure (R-24). La réponse est toujours la même : elle n'apprend rien. */
@Controller
@ConditionalOnWebApplication
class VisitController {

    static final String PATH = "/visits";

    private final PreparedPages pages;
    private final Visits visits;

    VisitController(PreparedPages pages, Visits visits) {
        this.pages = pages;
        this.visits = visits;
    }

    @PostMapping(path = PATH, consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    ResponseEntity<Void> count(HttpServletRequest request) {
        String page = request.getParameter("page");
        if (comesFromThisSite(request) && !refuses(request) && isOnline(page)) {
            visits.count(page, request.getParameter("from"), request.getParameter("cv") != null, request.getRemoteAddr(), request.getHeader(HttpHeaders.USER_AGENT));
        }
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    /** La clé de la page introuvable n'est pas une adresse : elle ne commence pas par une barre oblique. */
    private boolean isOnline(String page) {
        return page != null && page.startsWith("/") && pages.find(page).isPresent();
    }

    /** Un navigateur dit toujours quel site envoie une demande. Un autre site ne gonfle donc pas les chiffres avec ses propres visiteurs. */
    private static boolean comesFromThisSite(HttpServletRequest request) {
        String origin = request.getHeader(HttpHeaders.ORIGIN);
        String host = request.getHeader(HttpHeaders.HOST);
        if (origin == null || host == null) {
            return false;
        }
        try {
            return host.equalsIgnoreCase(URI.create(origin).getAuthority());
        } catch (IllegalArgumentException notAnAddress) {
            return false;
        }
    }

    /** R-25 : le navigateur demande à ne pas être suivi. Le script le respecte déjà, le serveur aussi. */
    private static boolean refuses(HttpServletRequest request) {
        return "1".equals(request.getHeader("Sec-GPC")) || "1".equals(request.getHeader("DNT"));
    }
}

package dev.harold.portfolio.admin;

import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.server.ResponseStatusException;

/**
 * Répond à Caddy, qui demande avant chaque page d'Umami si elle peut s'ouvrir (SEC-19). Une bonne réponse laisse passer.
 * Toute autre est montrée telle quelle : la page introuvable, qui ne dit pas ce qu'il y a derrière.
 */
@Controller
class VisitsDoorController {

    static final String PATH = "/visits-door";
    static final String ENTRANCE = "/entree";
    /** Le tableau de bord en lecture seule, créé par umami/setup.sql, et montré en français. */
    static final String DASHBOARD = "/share/visites?locale=fr-FR";
    static final String COOKIE = "visits";
    /** L'adresse entière : un paramètre de plus la fait refuser. */
    private static final Pattern WITH_PASS = Pattern.compile(Pattern.quote(ENTRANCE) + "\\?passe=([\\w-]{43})");

    private final AdminProperties properties;
    private final VisitsDoor door;

    VisitsDoorController(AdminProperties properties, VisitsDoor door) {
        this.properties = properties;
        this.door = door;
    }

    /** @param asked l'adresse demandée à Umami, avec ses paramètres */
    @GetMapping(PATH)
    ResponseEntity<Void> check(@RequestHeader("X-Forwarded-Uri") String asked, @CookieValue(name = COOKIE, required = false) String key) {
        Matcher entrance = WITH_PASS.matcher(asked);
        if (entrance.matches()) {
            return door.enter(entrance.group(1)).map(this::welcome).orElseThrow(VisitsDoorController::refusal);
        }
        if (key == null || !door.isOpen(key)) {
            throw refusal();
        }
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private ResponseEntity<Void> welcome(String key) {
        var cookie = ResponseCookie.from(COOKIE, key)
                .httpOnly(true)
                .secure(properties.secureCookies())
                // « Lax » : ce cookie doit suivre la redirection qui vient de l'administration. Il ne permet que de lire.
                .sameSite("Lax")
                .path("/")
                .build();
        return ResponseEntity.status(HttpStatus.SEE_OTHER)
                .header(HttpHeaders.LOCATION, DASHBOARD)
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .cacheControl(CacheControl.noStore())
                .build();
    }

    private static ResponseStatusException refusal() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}

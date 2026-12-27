package dev.harold.portfolio.admin;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** « Ouvrir Umami », dans Réglages (U-13). */
@Controller
class VisitsController {

    static final String PATH = "/visites";

    private final AdminSessions sessions;
    private final AdminProperties properties;
    private final VisitsDoor door;

    VisitsController(AdminSessions sessions, AdminProperties properties, VisitsDoor door) {
        this.sessions = sessions;
        this.properties = properties;
        this.door = door;
    }

    @GetMapping(PATH)
    ResponseEntity<Void> open(HttpServletRequest request) {
        String pass = door.newPass(sessions.current(request).orElseThrow());
        return ResponseEntity.status(HttpStatus.SEE_OTHER)
                .header(HttpHeaders.LOCATION, properties.visitsAddress() + VisitsDoorController.ENTRANCE + "?passe=" + pass)
                // Le passe ne sort pas de cette redirection : ni en mémoire du navigateur, ni dans l'adresse d'origine donnée à la page suivante.
                .header("Referrer-Policy", "no-referrer")
                .cacheControl(CacheControl.noStore())
                .build();
    }
}

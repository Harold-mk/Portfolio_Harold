package dev.harold.portfolio.publicsite;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Une panne provoquée, pour les tests seulement : elle n'est pas dans l'application. */
@RestController
class BrokenPage {

    static final String SECRET = "jdbc:postgresql://base-secrete";

    @GetMapping({"/fr/panne", "/en/failure"})
    String fail() {
        throw new IllegalStateException(SECRET);
    }
}

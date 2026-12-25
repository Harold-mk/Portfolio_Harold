package dev.harold.portfolio.admin;

import java.util.Set;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;

/** Toutes les adresses de l'administration affichent la même page. React y montre la bonne rubrique. */
@Controller
class AdminPageController {

    static final String SIGN_IN = "/connexion";
    static final String ACCESS_LINK = "/acces";
    private static final String HOME = "/articles";

    /** L'accueil et les sept rubriques du menu : il faut une session pour les ouvrir. */
    static final Set<String> SECTIONS = Set.of("/", HOME, "/projets", "/profil", "/pages", "/medias", "/messages", "/reglages");

    private final AdminProperties properties;

    AdminPageController(AdminProperties properties) {
        this.properties = properties;
    }

    @GetMapping("/")
    String home() {
        return "redirect:" + HOME;
    }

    @GetMapping({SIGN_IN, ACCESS_LINK, HOME, "/projets", "/profil", "/pages", "/medias", "/messages", "/reglages"})
    String page(Model model) {
        model.addAttribute("siteAddress", properties.siteAddress());
        return "admin";
    }
}

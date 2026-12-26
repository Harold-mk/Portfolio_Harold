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

    /** Les éditeurs et la lecture d'un message. L'adresse d'un contenu qui n'existe pas donne la même page : elle n'apprend rien. */
    static final String ARTICLE_EDITOR = HOME + "/";
    static final String PROJECT_EDITOR = "/projets/";
    static final String PAGE_EDITOR = "/pages/";
    static final String MESSAGE = "/messages/";

    private final AdminProperties properties;

    AdminPageController(AdminProperties properties) {
        this.properties = properties;
    }

    /** Sans session, ces adresses mènent à la connexion. */
    static boolean isSection(String path) {
        return SECTIONS.contains(path) || path.equals(VisitsController.PATH) || path.startsWith(ARTICLE_EDITOR) || path.startsWith(PROJECT_EDITOR) || path.startsWith(PAGE_EDITOR)
                || path.startsWith(MESSAGE);
    }

    @GetMapping("/")
    String home() {
        return "redirect:" + HOME;
    }

    @GetMapping({SIGN_IN, ACCESS_LINK, HOME, ARTICLE_EDITOR + "{id}", "/projets", PROJECT_EDITOR + "{id}", "/profil", "/pages", PAGE_EDITOR + "{id}",
             "/medias", "/messages", MESSAGE + "{id}", "/reglages"})
    String page(Model model) {
        model.addAttribute("siteAddress", properties.siteAddress());
        return "admin";
    }
}

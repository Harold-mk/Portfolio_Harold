package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.page.EditablePage;
import dev.harold.portfolio.core.project.Project;
import dev.harold.portfolio.core.project.Projects;
import dev.harold.portfolio.publicsite.ProjectPages;
import dev.harold.portfolio.publicsite.SitePages;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Arrays;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.server.ResponseStatusException;

/**
 * L'aperçu d'un projet ou d'une page (A-06) : la vraie page du site, à l'adresse de l'administration. Sans session, elle est introuvable (SEC-13).
 * C'est la seule page qui s'affiche dans un cadre, et seulement dans l'administration (SEC-10). Son adresse commence par la langue des textes.
 */
@Controller
class PreviewController {

    static final String FRENCH = "/fr/apercu/";
    static final String ENGLISH = "/en/apercu/";
    static final String PROJECTS = "projets/";
    static final String PAGES = "pages/";

    private final Projects projects;
    private final ProjectPages projectPages;
    private final SitePages sitePages;

    PreviewController(Projects projects, ProjectPages projectPages, SitePages sitePages) {
        this.projects = projects;
        this.projectPages = projectPages;
        this.sitePages = sitePages;
    }

    @GetMapping({FRENCH + PROJECTS + "{id}", ENGLISH + PROJECTS + "{id}"})
    String project(@PathVariable UUID id, HttpServletRequest request, Model model) {
        Project project;
        try {
            project = projects.get(id);
        } catch (NoSuchElementException missing) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        projectPages.preview(model, project, language(request), MediaController.IMAGE_FILES, addresses(PROJECTS + id));
        return ProjectPages.VIEW;
    }

    @GetMapping({FRENCH + PAGES + "{name}", ENGLISH + PAGES + "{name}"})
    String page(@PathVariable String name, HttpServletRequest request, Model model) {
        return Arrays.stream(EditablePage.values()).filter(page -> page.name().equals(name)).findFirst()
                .flatMap(page -> sitePages.preview(model, page, language(request), MediaController.IMAGE_FILES, addresses(PAGES + name)))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private static Language language(HttpServletRequest request) {
        return request.getRequestURI().startsWith(ENGLISH) ? Language.ENGLISH : Language.FRENCH;
    }

    private static Map<Language, String> addresses(String page) {
        return Map.of(Language.FRENCH, FRENCH + page, Language.ENGLISH, ENGLISH + page);
    }

    static boolean isPreview(HttpServletRequest request) {
        return request.getRequestURI().startsWith(FRENCH) || request.getRequestURI().startsWith(ENGLISH);
    }
}

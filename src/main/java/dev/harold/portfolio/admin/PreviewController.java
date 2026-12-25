package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.project.Project;
import dev.harold.portfolio.core.project.Projects;
import dev.harold.portfolio.publicsite.ProjectPages;
import jakarta.servlet.http.HttpServletRequest;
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
 * L'aperçu d'un brouillon (A-06) : la vraie page du site, à l'adresse de l'administration. Sans session, elle est introuvable (SEC-13).
 * C'est la seule page qui s'affiche dans un cadre, et seulement dans l'administration (SEC-10). Son adresse commence par la langue des textes.
 */
@Controller
class PreviewController {

    static final String FRENCH = "/fr/apercu/projets/";
    static final String ENGLISH = "/en/apercu/projets/";

    private final Projects projects;
    private final ProjectPages pages;

    PreviewController(Projects projects, ProjectPages pages) {
        this.projects = projects;
        this.pages = pages;
    }

    @GetMapping({FRENCH + "{id}", ENGLISH + "{id}"})
    String project(@PathVariable UUID id, HttpServletRequest request, Model model) {
        Project project;
        try {
            project = projects.get(id);
        } catch (NoSuchElementException missing) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        Language language = request.getRequestURI().startsWith(ENGLISH) ? Language.ENGLISH : Language.FRENCH;
        pages.preview(model, project, language, MediaController.IMAGE_FILES,
                Map.of(Language.FRENCH, FRENCH + id, Language.ENGLISH, ENGLISH + id));
        return ProjectPages.VIEW;
    }

    static boolean isPreview(HttpServletRequest request) {
        return request.getRequestURI().startsWith(FRENCH) || request.getRequestURI().startsWith(ENGLISH);
    }
}

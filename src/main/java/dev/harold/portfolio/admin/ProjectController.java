package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.media.Images;
import dev.harold.portfolio.core.project.Categories;
import dev.harold.portfolio.core.project.Category;
import dev.harold.portfolio.core.project.Drawing;
import dev.harold.portfolio.core.project.Project;
import dev.harold.portfolio.core.project.ProjectContent;
import dev.harold.portfolio.core.project.Projects;
import dev.harold.portfolio.publicsite.ProjectPages;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

/** Projets et catégories (A-03, U-10). Il faut une session et son jeton. */
@RestController
@RequestMapping("/api")
class ProjectController {

    private static final int THUMBNAIL = 480;
    private static final int HOME_PLACES = 3;

    /**
     * Une ligne de la liste.
     *
     * @param month     « 2026-10 »
     * @param homePlace sa place sur l'accueil, ou 0
     * @param image     sa petite image, ou rien
     * @param drawing   le dessin de sa catégorie, pour un projet sans image
     */
    record Row(UUID id, String title, List<UUID> categories, Project.Status status, String month, int homePlace, String image, Drawing drawing) {
    }

    /**
     * Un projet ouvert dans l'éditeur.
     *
     * @param homePlace la place choisie, en vigueur à la prochaine mise en ligne
     * @param addresses ses adresses, ou celles qu'il aurait aujourd'hui
     * @param missing   ce qui empêche sa mise en ligne
     */
    record ProjectView(UUID id, int version, Project.Status status, boolean online, ProjectContent content, int homePlace, Addresses addresses,
                       List<MissingText> missing, Instant changedAt) {
    }

    record Addresses(String french, String english) {
    }

    /** @param force écrase la version d'un autre appareil, après une question */
    record ProjectForm(Integer version, ProjectContent content, Integer homePlace, Boolean force) {
    }

    record VersionForm(int version) {
    }

    /** @param leftHome le titre du projet qui quitte l'accueil, ou rien */
    record PublicationView(ProjectView project, String leftHome) {
    }

    record CategoriesForm(List<Category> categories) {
    }

    private final Projects projects;
    private final Categories categories;
    private final Images images;
    private final ProjectPages pages;
    private final JsonMapper json;

    ProjectController(Projects projects, Categories categories, Images images, ProjectPages pages, JsonMapper json) {
        this.projects = projects;
        this.categories = categories;
        this.images = images;
        this.pages = pages;
        this.json = json;
    }

    /** Les brouillons d'abord, puis les projets en ligne, du plus récent au plus ancien. */
    @GetMapping("/projects")
    List<Row> projects() {
        Map<UUID, Category> known = categories.all().stream().collect(Collectors.toMap(Category::id, Function.identity()));
        return projects.all().stream().sorted(Comparator.comparing((Project project) -> project.published() != null))
                .map(project -> row(project, known)).toList();
    }

    @GetMapping("/projects/{id}")
    ProjectView project(@PathVariable UUID id) {
        return view(projects.get(id));
    }

    @PostMapping("/projects")
    ProjectView create(@RequestBody ProjectForm form) {
        return view(projects.create(content(form), homePlace(form)));
    }

    @PostMapping("/projects/{id}")
    ProjectView save(@PathVariable UUID id, @RequestBody ProjectForm form) {
        return view(projects.save(id, form.version() == null ? 0 : form.version(), content(form), homePlace(form), Boolean.TRUE.equals(form.force())));
    }

    @PostMapping("/projects/{id}/publish")
    PublicationView publish(@PathVariable UUID id, @RequestBody VersionForm form, HttpServletRequest request) {
        Projects.Publication publication = projects.publish(id, form.version(), RequestVisitor.of(request).deviceName());
        Text leftHome = publication.leftHome();
        return new PublicationView(view(publication.project()), leftHome == null ? null : leftHome.fr());
    }

    @PostMapping("/projects/{id}/withdraw")
    ProjectView withdraw(@PathVariable UUID id, HttpServletRequest request) {
        return view(projects.withdraw(id, RequestVisitor.of(request).deviceName()));
    }

    @PostMapping("/projects/{id}/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id, HttpServletRequest request) {
        projects.delete(id, RequestVisitor.of(request).deviceName());
    }

    @GetMapping("/categories")
    List<Category> categories() {
        return categories.all();
    }

    /** La liste entière, dans son nouvel ordre. Chaque nom existe dans les deux langues. */
    @PostMapping("/categories")
    List<Category> replaceCategories(@RequestBody CategoriesForm form, HttpServletRequest request) {
        List<Category> wanted = form.categories() == null ? List.of() : form.categories().stream().filter(Objects::nonNull).toList();
        Texts.of(json.writeValueAsString(wanted));
        if (wanted.isEmpty() || wanted.stream().anyMatch(category -> category.name().fr().isBlank() || category.name().en().isBlank())) {
            throw new ProblemException(Problem.of("NAME_MISSING"));
        }
        return categories.replace(wanted, RequestVisitor.of(request).deviceName());
    }

    private ProjectContent content(ProjectForm form) {
        ProjectContent content = form.content() == null ? json.readValue("{}", ProjectContent.class) : form.content();
        Texts.whole(json.writeValueAsString(content));
        return content;
    }

    private static Integer homePlace(ProjectForm form) {
        if (form.homePlace() == null) {
            return null;
        }
        return Math.clamp(form.homePlace(), 0, HOME_PLACES);
    }

    private Row row(Project project, Map<UUID, Category> known) {
        ProjectContent draft = project.draft();
        String image = draft.image() == null ? null
                : images.find(draft.image()).map(found -> MediaController.IMAGE_FILES + found.picture().nameFor(THUMBNAIL)).orElse(null);
        Drawing drawing = draft.categories().stream().map(known::get).filter(Objects::nonNull).map(Category::drawing).findFirst().orElse(Drawing.PLAIN);
        return new Row(project.id(), draft.title().fr(), draft.categories(), project.status(), draft.month(), project.homePlace(), image, drawing);
    }

    private ProjectView view(Project project) {
        return new ProjectView(project.id(), project.version(), project.status(), project.published() != null, project.draft(), project.wantedHomePlace(),
                new Addresses(pages.path(project, Language.FRENCH), pages.path(project, Language.ENGLISH)),
                projects.missing(project.draft()), project.changedAt());
    }
}

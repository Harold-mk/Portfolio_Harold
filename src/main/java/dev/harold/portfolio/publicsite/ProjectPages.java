package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.media.Image;
import dev.harold.portfolio.core.media.Images;
import dev.harold.portfolio.core.project.Categories;
import dev.harold.portfolio.core.project.Category;
import dev.harold.portfolio.core.project.Drawing;
import dev.harold.portfolio.core.project.Project;
import dev.harold.portfolio.core.project.ProjectContent;
import dev.harold.portfolio.core.project.Projects;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.ui.Model;

/** Prépare la fiche d'un projet : la même pour un visiteur et pour l'aperçu de l'administration (A-06). */
@Component
public class ProjectPages {

    /** Le gabarit de la fiche. */
    public static final String VIEW = "pages/project";

    private final Projects projects;
    private final Categories categories;
    private final Images images;
    private final PageFrame frame;

    ProjectPages(Projects projects, Categories categories, Images images, PageFrame frame) {
        this.projects = projects;
        this.categories = categories;
        this.images = images;
        this.frame = frame;
    }

    List<Project> online() {
        return projects.online();
    }

    /**
     * La fiche en ligne d'un projet publié.
     *
     * @param online tous les projets en ligne, déjà lus : la base n'est pas relue pour chaque page
     * @param shared le nom de l'image de son lien partagé, si elle a pu être dessinée
     */
    void fill(Model model, Project project, List<Project> online, Language language, Optional<String> shared) {
        ProjectContent content = project.published();
        frame.fill(model, language, SitePage.WORK, new PageFrame.Head(frame.signed(content.title().in(language), language), content.phrase().in(language),
                Map.of(Language.FRENCH, path(project, Language.FRENCH), Language.ENGLISH, path(project, Language.ENGLISH))));
        shared.ifPresent(name -> model.addAttribute("share", new PageFrame.Share(PublicImageController.FOLDER + name, content.title().in(language))));
        model.addAttribute("project", page(project, content, online, language, PublicImageController.FOLDER));
    }

    /**
     * Le brouillon, comme un visiteur le verra. Une traduction absente reste en français, soulignée.
     *
     * @param folder l'adresse des images dans l'administration : un brouillon peut montrer une image qui n'est pas en ligne
     * @param paths  les adresses de l'aperçu, pour le lien qui change la langue
     */
    public void preview(Model model, Project project, Language language, String folder, Map<Language, String> paths) {
        frame.fillPreview(model, language, SitePage.WORK, frame.signed(Words.of(project.draft().title(), language).text(), language), paths);
        model.addAttribute("project", page(project, project.draft(), projects.online(), language, folder));
    }

    /** Les mêmes projets, prêts pour une liste. */
    List<ProjectCard> cards(List<Project> shown, Language language, String folder) {
        Map<UUID, Category> known = categories();
        return shown.stream().map(project -> {
            ProjectContent content = project.published();
            return new ProjectCard(project.id(), path(project, language), Words.of(content.title(), language), Words.of(content.phrase(), language),
                    content.categories(), names(content, known, language), content.yearMonth().map(month -> Months.withYear(month, language)).orElse(""),
                    image(content, language, folder), drawing(content, known));
        }).toList();
    }

    /** P-07 : les catégories de ces projets, dans l'ordre de l'administration. */
    List<WorkPage.Filter> filters(Set<UUID> kinds, Language language) {
        return categories.all().stream().filter(category -> kinds.contains(category.id()))
                .map(category -> new WorkPage.Filter(category.id(), Words.of(category.name(), language).text(), category.formula().strip())).toList();
    }

    /** Ce que montre l'image de son lien partagé (R-22). */
    ShareImages.Subject shared(Project project, Language language) {
        ProjectContent content = project.published();
        Map<UUID, Category> known = categories();
        return new ShareImages.Subject(Words.of(content.title(), language).text(),
                content.categories().stream().map(known::get).filter(Objects::nonNull).map(category -> category.name().in(language)).toList(),
                Optional.ofNullable(content.image()).flatMap(images::find).map(image -> image.picture(language)).orElse(null), drawing(content, known));
    }

    /** L'adresse d'un projet dans le site. */
    public String path(Project project, Language language) {
        return SitePage.WORK.path(language) + "/" + projects.futureSlug(project, language);
    }

    private ProjectPage page(Project project, ProjectContent content, List<Project> online, Language language, String folder) {
        Map<UUID, Category> known = categories();
        return new ProjectPage(
                Words.of(content.title(), language),
                names(content, known, language),
                content.yearMonth().map(month -> Months.capitalized(Months.withYear(month, language), language)).orElse(""),
                Words.of(content.duration(), language), Words.of(content.role(), language), Words.of(content.part(), language),
                content.technologies().strip(), content.demoLink().orElse(null), content.codeLink().orElse(null),
                image(content, language, folder),
                Words.of(content.problem(), language).paragraphs(),
                content.steps().stream().filter(step -> !step.title().isEmpty() || !step.text().isEmpty())
                        .map(step -> new ProjectPage.Step(Words.of(step.title(), language), Words.of(step.text(), language), step.formula().strip())).toList(),
                Words.of(content.solution(), language).paragraphs(),
                content.measures().stream().filter(measure -> !measure.value().isEmpty())
                        .map(measure -> new ProjectPage.Measure(Words.of(measure.value(), language), Words.of(measure.label(), language))).toList(),
                content.views().stream().flatMap(view -> shot(view.image(), language, folder, view.description(), view.caption()).stream()).toList(),
                next(project, online, known, language, folder));
    }

    private Map<UUID, Category> categories() {
        return categories.all().stream().collect(Collectors.toMap(Category::id, category -> category));
    }

    private static String names(ProjectContent content, Map<UUID, Category> known, Language language) {
        return content.categories().stream().map(known::get).filter(Objects::nonNull).map(category -> category.name().in(language)).collect(Collectors.joining(", "));
    }

    /** Le dessin de sa première catégorie, pour un projet sans image. */
    private static Drawing drawing(ProjectContent content, Map<UUID, Category> known) {
        return content.categories().stream().map(known::get).filter(Objects::nonNull).map(Category::drawing).findFirst().orElse(Drawing.PLAIN);
    }

    private Shot image(ProjectContent content, Language language, String folder) {
        return Optional.ofNullable(content.image()).flatMap(images::find)
                .flatMap(image -> shot(image.id(), language, folder, image.description(), Text.EMPTY)).orElse(null);
    }

    private Optional<Shot> shot(UUID id, Language language, String folder, Text description, Text caption) {
        return images.find(id).map((Image image) -> Shot.of(image.picture(language), folder, Words.of(description, language), Words.of(caption, language)));
    }

    /** L'ordre de la page Réalisations. Après le dernier, on revient au premier. */
    private ProjectPage.Next next(Project project, List<Project> online, Map<UUID, Category> known, Language language, String folder) {
        int here = online.stream().map(Project::id).toList().indexOf(project.id());
        // Un brouillon n'a pas encore de rang : l'aperçu montre alors le premier projet du site.
        Optional<Project> found = online.isEmpty() ? Optional.empty() : Optional.of(online.get((here + 1) % online.size()));
        return found.filter(next -> !next.id().equals(project.id())).map(next -> {
            ProjectContent content = next.published();
            return new ProjectPage.Next(Words.of(content.title(), language).text(), path(next, language),
                    image(content, language, folder), drawing(content, known));
        }).orElse(null);
    }
}

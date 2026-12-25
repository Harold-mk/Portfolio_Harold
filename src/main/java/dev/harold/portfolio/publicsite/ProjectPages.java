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
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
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

    /** La fiche en ligne à cette adresse. Un brouillon ou un projet retiré est introuvable (SEC-13). */
    boolean showOnline(Model model, Language language, String slug) {
        Optional<Project> found = projects.online().stream().filter(project -> project.slug(language).equals(slug)).findFirst();
        found.ifPresent(project -> {
            ProjectContent content = project.published();
            frame.fill(model, language, SitePage.WORK, new PageFrame.Head(frame.signed(content.title().in(language), language), content.phrase().in(language),
                    Map.of(Language.FRENCH, path(project, Language.FRENCH), Language.ENGLISH, path(project, Language.ENGLISH))));
            model.addAttribute("project", page(project, content, language, PublicImageController.FOLDER));
        });
        return found.isPresent();
    }

    /**
     * Le brouillon, comme un visiteur le verra. Une traduction absente reste en français, soulignée.
     *
     * @param folder l'adresse des images dans l'administration : un brouillon peut montrer une image qui n'est pas en ligne
     * @param paths  les adresses de l'aperçu, pour le lien qui change la langue
     */
    public void preview(Model model, Project project, Language language, String folder, Map<Language, String> paths) {
        frame.fillPreview(model, language, SitePage.WORK, frame.signed(Words.of(project.draft().title(), language).text(), language), paths);
        model.addAttribute("project", page(project, project.draft(), language, folder));
    }

    /** L'adresse d'un projet dans le site. */
    public String path(Project project, Language language) {
        return SitePage.WORK.path(language) + "/" + projects.futureSlug(project, language);
    }

    private ProjectPage page(Project project, ProjectContent content, Language language, String folder) {
        Map<UUID, Category> known = categories.all().stream().collect(Collectors.toMap(Category::id, category -> category));
        return new ProjectPage(
                Words.of(content.title(), language),
                content.categories().stream().map(known::get).filter(Objects::nonNull).map(category -> category.name().in(language))
                        .collect(Collectors.joining(", ")),
                content.yearMonth().map(month -> date(month, language)).orElse(""),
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
                next(project, known, language));
    }

    private Shot image(ProjectContent content, Language language, String folder) {
        return Optional.ofNullable(content.image()).flatMap(images::find)
                .flatMap(image -> shot(image.id(), language, folder, image.description(), Text.EMPTY)).orElse(null);
    }

    private Optional<Shot> shot(UUID id, Language language, String folder, Text description, Text caption) {
        return images.find(id).map((Image image) -> Shot.of(image.picture(language), folder, Words.of(description, language), Words.of(caption, language)));
    }

    /** L'ordre de la page Réalisations. Après le dernier, on revient au premier. */
    private ProjectPage.Next next(Project project, Map<UUID, Category> known, Language language) {
        List<Project> online = projects.online();
        int here = online.stream().map(Project::id).toList().indexOf(project.id());
        // Un brouillon n'a pas encore de rang : l'aperçu montre alors le premier projet du site.
        Optional<Project> found = online.isEmpty() ? Optional.empty() : Optional.of(online.get((here + 1) % online.size()));
        return found.filter(next -> !next.id().equals(project.id())).map(next -> {
            ProjectContent content = next.published();
            Drawing drawing = content.categories().stream().map(known::get).filter(Objects::nonNull).map(Category::drawing).findFirst().orElse(Drawing.PLAIN);
            return new ProjectPage.Next(Words.of(content.title(), language).text(), path(next, language),
                    image(content, language, PublicImageController.FOLDER), drawing);
        }).orElse(null);
    }

    /** « Octobre 2026 » ou « October 2026 » */
    private static String date(YearMonth month, Language language) {
        String date = DateTimeFormatter.ofPattern("LLLL uuuu", language.locale()).format(month);
        return date.substring(0, 1).toUpperCase(language.locale()) + date.substring(1);
    }
}

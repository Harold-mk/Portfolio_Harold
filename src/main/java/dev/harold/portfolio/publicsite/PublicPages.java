package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.media.Images;
import dev.harold.portfolio.core.page.EditablePage;
import dev.harold.portfolio.core.page.PageContent;
import dev.harold.portfolio.core.page.Pages;
import dev.harold.portfolio.core.project.Project;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Component;
import org.springframework.ui.ExtendedModelMap;
import org.springframework.ui.Model;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.ISpringTemplateEngine;

/** Toutes les pages que voit un visiteur, avec les contenus en ligne à cet instant. */
@Component
class PublicPages {

    /**
     * Une page à préparer.
     *
     * @param path    son adresse
     * @param content son HTML entier, écrit au moment où on le demande
     */
    record Sheet(String path, Supplier<String> content) {
    }

    private final SiteProperties properties;
    private final PageFrame frame;
    private final ProjectPages projects;
    private final Pages pages;
    private final Images images;
    private final MessageSource texts;
    private final ISpringTemplateEngine templates;

    PublicPages(SiteProperties properties, PageFrame frame, ProjectPages projects, Pages pages, Images images, MessageSource texts,
                ISpringTemplateEngine templates) {
        this.properties = properties;
        this.frame = frame;
        this.projects = projects;
        this.pages = pages;
        this.images = images;
        this.texts = texts;
        this.templates = templates;
    }

    List<Sheet> all() {
        var sheets = new ArrayList<Sheet>();
        List<Project> online = projects.online();
        for (Language language : Language.values()) {
            for (SitePage page : SitePage.values()) {
                if (page != SitePage.COMPONENTS || properties.showComponents()) {
                    sheets.add(sheet(page.path(language), language, model -> fill(model, language, page)));
                }
            }
            for (Project project : online) {
                sheets.add(sheet(projects.path(project, language), language, model -> {
                    projects.fill(model, project, language);
                    return ProjectPages.VIEW;
                }));
            }
        }
        return sheets;
    }

    /** SEC-13 : les noms des images que ces pages peuvent montrer. */
    Set<String> images() {
        return images.onlineNames();
    }

    /** @param filling remplit la page, et rend le nom de son gabarit */
    private Sheet sheet(String path, Language language, Function<Model, String> filling) {
        return new Sheet(path, () -> {
            var model = new ExtendedModelMap();
            String view = filling.apply(model);
            return templates.process(view, new Context(language.locale(), model));
        });
    }

    private String fill(Model model, Language language, SitePage page) {
        String name = texts.getMessage(page.messageKey(), null, language.locale());
        Optional<PageContent> written = page.written().flatMap(pages::online);
        frame.fill(model, language, page, written
                .map(content -> new PageFrame.Head(content.text(EditablePage.GOOGLE_TITLE).in(language), content.text(EditablePage.GOOGLE_DESCRIPTION).in(language),
                        page.paths()))
                .orElseGet(() -> new PageFrame.Head(frame.signed(name, language), null, page.paths())));
        model.addAttribute("heading", written.map(content -> Words.of(content.text(EditablePage.TITLE), language).text()).orElse(name));
        return page == SitePage.COMPONENTS ? "pages/components" : "pages/title-only";
    }
}

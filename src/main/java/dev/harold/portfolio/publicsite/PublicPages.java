package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.article.Article;
import dev.harold.portfolio.core.media.CurriculumVitae;
import dev.harold.portfolio.core.media.CurriculumVitae.Document;
import dev.harold.portfolio.core.media.Images;
import dev.harold.portfolio.core.page.EditablePage;
import dev.harold.portfolio.core.page.PageContent;
import dev.harold.portfolio.core.page.Pages;
import dev.harold.portfolio.core.project.Project;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;
import org.springframework.context.MessageSource;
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
     * @param content son contenu, écrit au moment où on le demande
     * @param shared  le nom de l'image de son lien partagé, si elle a la sienne
     * @param listed  le plan du site la cite (Q-05)
     */
    record Sheet(String path, Supplier<Written> content, Optional<String> shared, boolean listed) {
    }

    /** @param context ce qui a rempli la page, si elle répond à un formulaire : elle s'écrit alors de nouveau, sans lire la base */
    record Written(String html, Optional<Context> context) {
    }

    /** La clé de la page introuvable. Elle ne commence pas par une barre oblique : aucune adresse ne mène à elle. */
    static final String NOT_FOUND = "not-found/";

    private final SiteProperties properties;
    private final PageFrame frame;
    private final ProjectPages projects;
    private final ArticlePages articles;
    private final SitePages contents;
    private final ShareImages shareImages;
    private final Pages pages;
    private final Images images;
    private final CurriculumVitae cv;
    private final ISpringTemplateEngine templates;
    private final MessageSource texts;
    private final SiteMap map;

    PublicPages(SiteProperties properties, PageFrame frame, ProjectPages projects, ArticlePages articles, SitePages contents, ShareImages shareImages, Pages pages, Images images,
                CurriculumVitae cv, ISpringTemplateEngine templates, MessageSource texts, SiteMap map) {
        this.properties = properties;
        this.frame = frame;
        this.projects = projects;
        this.articles = articles;
        this.contents = contents;
        this.shareImages = shareImages;
        this.pages = pages;
        this.images = images;
        this.cv = cv;
        this.templates = templates;
        this.texts = texts;
        this.map = map;
    }

    List<Sheet> all() {
        var sheets = new ArrayList<Sheet>();
        List<Project> online = projects.online();
        for (Language language : Language.values()) {
            for (SitePage page : SitePage.values()) {
                if (page != SitePage.COMPONENTS || properties.showComponents()) {
                    sheets.add(sheet(page.path(language), language, Optional.empty(), page != SitePage.COMPONENTS, model -> fill(model, language, page)));
                }
            }
            sheets.add(sheet(NOT_FOUND + language.code(), language, Optional.empty(), false, model -> {
                frame.fillMessage(model, language, texts.getMessage("not-found.name", null, language.locale()));
                return "pages/not-found";
            }));
            for (Project project : online) {
                Optional<String> shared = shareImages.draw(projects.shared(project, language));
                sheets.add(sheet(projects.path(project, language), language, shared, true, model -> {
                    projects.fill(model, project, online, language, shared);
                    return ProjectPages.VIEW;
                }));
            }
            for (Article article : articles.online()) {
                Optional<String> shared = shareImages.draw(articles.shared(article));
                // Un article est en français, même sous les menus anglais : Google ne lit que sa page française.
                sheets.add(sheet(articles.path(article, language), language, shared, language == Language.FRENCH, model -> {
                    articles.fill(model, article, language, shared);
                    return ArticlePages.VIEW;
                }));
            }
        }
        return sheets;
    }

    /** R-20 : une page change toute seule à ce moment, ou jamais. */
    Optional<Instant> endOfNew() {
        return articles.endOfNew();
    }

    /** SEC-13 : les noms des images que ces pages peuvent montrer. */
    Set<String> images() {
        return images.onlineNames();
    }

    /** Le plan du site, avec les pages qu'il cite (Q-05). */
    String map(Map<String, String> listed) {
        return map.write(listed);
    }

    /** Supprime les images des liens partagés que plus aucune page ne montre. */
    void forgetOthers(Set<String> shared) {
        shareImages.keepOnly(shared);
    }

    Optional<Document> cv() {
        return cv.current();
    }

    /** @param filling remplit la page, et rend le nom de son gabarit */
    private Sheet sheet(String path, Language language, Optional<String> shared, boolean listed, Function<Model, String> filling) {
        return new Sheet(path, () -> {
            var model = new ExtendedModelMap();
            String view = filling.apply(model);
            var context = new Context(language.locale(), model);
            return new Written(templates.process(view, context), view.equals(SitePages.CONTACT) ? Optional.of(context) : Optional.empty());
        }, shared, listed);
    }

    /** Une page légale se présente à Google avec sa première phrase. */
    private String description(SitePage page, Language language) {
        return switch (page) {
            case LEGAL_NOTICE -> texts.getMessage("legal-notice.lead", null, language.locale());
            case PRIVACY_POLICY -> texts.getMessage("privacy.lead", null, language.locale());
            default -> null;
        };
    }

    private String fill(Model model, Language language, SitePage page) {
        Optional<PageContent> written = page.written().flatMap(pages::online);
        frame.fill(model, language, page, written
                .map(content -> new PageFrame.Head(content.text(EditablePage.GOOGLE_TITLE).in(language), content.text(EditablePage.GOOGLE_DESCRIPTION).in(language),
                        page.paths()))
                .orElseGet(() -> new PageFrame.Head(frame.signed(frame.name(page, language), language), description(page, language), page.paths())));
        return page == SitePage.COMPONENTS ? "pages/components" : contents.fill(model, page, written.orElse(null), language);
    }
}

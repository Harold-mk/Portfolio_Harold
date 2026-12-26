package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.article.Article;
import dev.harold.portfolio.core.article.ArticleContent;
import dev.harold.portfolio.core.article.Articles;
import dev.harold.portfolio.core.article.Tag;
import dev.harold.portfolio.core.article.TagDrawing;
import dev.harold.portfolio.core.article.Tags;
import dev.harold.portfolio.publicsite.ArticlePages;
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

/** Articles et étiquettes (A-03, A-04, U-10). Il faut une session et son jeton. */
@RestController
@RequestMapping("/api")
class ArticleController {

    /**
     * Une ligne de la liste.
     *
     * @param publishedAt sa première mise en ligne, ou rien
     * @param drawing     le dessin de sa première étiquette, ou rien
     */
    record Row(UUID id, String title, List<UUID> tags, Article.Status status, Instant publishedAt, Instant changedAt, TagDrawing drawing) {
    }

    /**
     * Un article ouvert dans l'éditeur.
     *
     * @param addresses ses adresses, ou celles qu'il aurait aujourd'hui
     * @param minutes   son temps de lecture (R-07)
     * @param missing   ce qui empêche sa mise en ligne
     */
    record ArticleView(UUID id, int version, Article.Status status, boolean online, ArticleContent content, ProjectController.Addresses addresses, int minutes,
                       List<MissingText> missing, Instant changedAt) {
    }

    /** @param force écrase la version d'un autre appareil, après une question */
    record ArticleForm(Integer version, ArticleContent content, Boolean force) {
    }

    record VersionForm(int version) {
    }

    record TagsForm(List<Tag> tags) {
    }

    private final Articles articles;
    private final Tags tags;
    private final ArticlePages pages;
    private final JsonMapper json;

    ArticleController(Articles articles, Tags tags, ArticlePages pages, JsonMapper json) {
        this.articles = articles;
        this.tags = tags;
        this.pages = pages;
        this.json = json;
    }

    /** Les brouillons d'abord, puis les articles en ligne, du plus récent au plus ancien. */
    @GetMapping("/articles")
    List<Row> articles() {
        Map<UUID, Tag> known = tags.all().stream().collect(Collectors.toMap(Tag::id, Function.identity()));
        return articles.all().stream().sorted(Comparator.comparing((Article article) -> article.published() != null))
                .map(article -> new Row(article.id(), article.draft().title(), article.draft().tags(), article.status(), article.publishedAt(), article.changedAt(),
                        article.draft().tags().stream().map(known::get).filter(Objects::nonNull).map(Tag::drawing).findFirst().orElse(null)))
                .toList();
    }

    @GetMapping("/articles/{id}")
    ArticleView article(@PathVariable UUID id) {
        return view(articles.get(id));
    }

    @PostMapping("/articles")
    ArticleView create(@RequestBody ArticleForm form) {
        return view(articles.create(content(form)));
    }

    @PostMapping("/articles/{id}")
    ArticleView save(@PathVariable UUID id, @RequestBody ArticleForm form) {
        return view(articles.save(id, form.version() == null ? 0 : form.version(), content(form), Boolean.TRUE.equals(form.force())));
    }

    @PostMapping("/articles/{id}/publish")
    ArticleView publish(@PathVariable UUID id, @RequestBody VersionForm form, HttpServletRequest request) {
        return view(articles.publish(id, form.version(), RequestVisitor.of(request).deviceName()));
    }

    @PostMapping("/articles/{id}/withdraw")
    ArticleView withdraw(@PathVariable UUID id, HttpServletRequest request) {
        return view(articles.withdraw(id, RequestVisitor.of(request).deviceName()));
    }

    @PostMapping("/articles/{id}/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id, HttpServletRequest request) {
        articles.delete(id, RequestVisitor.of(request).deviceName());
    }

    @GetMapping("/tags")
    List<Tag> tags() {
        return tags.all();
    }

    /** La liste entière, dans son nouvel ordre. */
    @PostMapping("/tags")
    List<Tag> replaceTags(@RequestBody TagsForm form, HttpServletRequest request) {
        List<Tag> wanted = form.tags() == null ? List.of() : form.tags().stream().filter(Objects::nonNull).toList();
        Texts.of(json.writeValueAsString(wanted));
        if (wanted.isEmpty() || wanted.stream().anyMatch(tag -> tag.name().isBlank())) {
            throw new ProblemException(Problem.of("NAME_MISSING"));
        }
        return tags.replace(wanted, RequestVisitor.of(request).deviceName());
    }

    private ArticleContent content(ArticleForm form) {
        ArticleContent content = form.content() == null ? new ArticleContent(null, null, null, null, null) : form.content();
        Texts.article(json.writeValueAsString(content));
        return content;
    }

    private ArticleView view(Article article) {
        return new ArticleView(article.id(), article.version(), article.status(), article.published() != null, article.draft(),
                new ProjectController.Addresses(pages.path(article, Language.FRENCH), pages.path(article, Language.ENGLISH)), article.draft().minutes(),
                articles.missing(article.draft()), article.changedAt());
    }
}

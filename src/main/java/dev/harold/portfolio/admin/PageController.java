package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.page.EditablePage;
import dev.harold.portfolio.core.page.Page;
import dev.harold.portfolio.core.page.PageContent;
import dev.harold.portfolio.core.page.Pages;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

/** Textes des pages (A-03). Il faut une session et son jeton. */
@RestController
@RequestMapping("/api/pages")
class PageController {

    /** @param title le titre écrit en haut de la page */
    record Row(EditablePage id, String title, Page.Status status) {
    }

    /** @param missing ce qui empêche la mise à jour du site */
    record PageView(EditablePage id, int version, Page.Status status, PageContent content, List<MissingText> missing, Instant changedAt) {
    }

    /** @param force écrase la version d'un autre appareil, après une question */
    record PageForm(Integer version, PageContent content, Boolean force) {
    }

    private final Pages pages;
    private final JsonMapper json;

    PageController(Pages pages, JsonMapper json) {
        this.pages = pages;
        this.json = json;
    }

    @GetMapping
    List<Row> pages() {
        return pages.all().stream().map(page -> new Row(page.id(), page.draft().text(EditablePage.TITLE).fr(), page.status())).toList();
    }

    @GetMapping("/{id}")
    PageView page(@PathVariable EditablePage id) {
        return view(pages.get(id));
    }

    @PostMapping("/{id}")
    PageView save(@PathVariable EditablePage id, @RequestBody PageForm form) {
        PageContent content = form.content() == null ? new PageContent(null, null) : form.content();
        Texts.whole(json.writeValueAsString(content));
        return view(pages.save(id, version(form), content, Boolean.TRUE.equals(form.force())));
    }

    @PostMapping("/{id}/publish")
    PageView publish(@PathVariable EditablePage id, @RequestBody PageForm form, HttpServletRequest request) {
        return view(pages.publish(id, version(form), RequestVisitor.of(request).deviceName()));
    }

    private static int version(PageForm form) {
        return form.version() == null ? 0 : form.version();
    }

    private static PageView view(Page page) {
        return new PageView(page.id(), page.version(), page.status(), page.draft(), page.missing(), page.changedAt());
    }
}

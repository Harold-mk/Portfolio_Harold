package dev.harold.portfolio.core.article;

import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Les étiquettes du blog, dans l'ordre choisi par Harold (B-03, R-18). */
@Service
public class Tags {

    private final JdbcClient database;
    private final ArticleStore store;
    private final Journal journal;
    private final SiteChanges changes;

    Tags(JdbcClient database, ArticleStore store, Journal journal, SiteChanges changes) {
        this.database = database;
        this.store = store;
        this.journal = journal;
        this.changes = changes;
    }

    public List<Tag> all() {
        return database.sql("select * from tag order by position")
                .query((row, number) -> new Tag(row.getObject("id", UUID.class), row.getString("name"), TagDrawing.valueOf(row.getString("drawing"))))
                .list();
    }

    /** Remplace la liste entière : ce qui n'y est plus est supprimé. Une étiquette sans identifiant est nouvelle. */
    @Transactional
    public List<Tag> replace(List<Tag> wanted, String device) {
        List<Tag> current = all();
        Set<UUID> removed = current.stream().map(Tag::id).collect(Collectors.toSet());
        var kept = new ArrayList<Tag>();
        for (Tag tag : wanted) {
            kept.add(new Tag(removed.remove(tag.id()) ? tag.id() : UUID.randomUUID(), tag.name(), tag.drawing()));
        }
        removeFromArticles(removed);
        database.sql("delete from tag").update();
        for (int i = 0; i < kept.size(); i++) {
            database.sql("insert into tag (id, name, drawing, position) values (:id, :name, :drawing, :position)")
                    .param("id", kept.get(i).id())
                    .param("name", kept.get(i).name())
                    .param("drawing", kept.get(i).drawing().name())
                    .param("position", i + 1)
                    .update();
        }
        if (!kept.equals(current)) {
            journal.record(JournalAction.SETTINGS_CHANGED, device, "Étiquettes du blog");
            changes.record();
        }
        return kept;
    }

    private void removeFromArticles(Set<UUID> removed) {
        if (removed.isEmpty()) {
            return;
        }
        List<Article> articles = store.lockAll();
        List<String> blocked = articles.stream()
                .filter(article -> isOrphan(article.draft(), removed) || isOrphan(article.published(), removed)).map(Article::name).toList();
        if (!blocked.isEmpty()) {
            throw new RefusedChangeException(RefusedChangeException.Reason.ONLY_TAG, blocked);
        }
        articles.forEach(article -> store.changeTags(article,
                content -> content.withTags(content.tags().stream().filter(tag -> !removed.contains(tag)).toList())));
    }

    private static boolean isOrphan(ArticleContent content, Set<UUID> removed) {
        return content != null && !content.tags().isEmpty() && removed.containsAll(content.tags());
    }
}

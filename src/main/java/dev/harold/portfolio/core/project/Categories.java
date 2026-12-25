package dev.harold.portfolio.core.project;

import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Les catégories des projets, dans l'ordre choisi par Harold (P-07, R-18). */
@Service
public class Categories {

    private final JdbcClient database;
    private final ProjectStore store;
    private final Journal journal;
    private final SiteChanges changes;

    Categories(JdbcClient database, ProjectStore store, Journal journal, SiteChanges changes) {
        this.database = database;
        this.store = store;
        this.journal = journal;
        this.changes = changes;
    }

    public List<Category> all() {
        return database.sql("select * from category order by position").query(Categories::read).list();
    }

    Map<UUID, Category> byId() {
        return all().stream().collect(Collectors.toMap(Category::id, Function.identity()));
    }

    /** Remplace la liste entière : ce qui n'y est plus est supprimé. Une catégorie sans identifiant est nouvelle. */
    @Transactional
    public List<Category> replace(List<Category> wanted, String device) {
        List<Category> current = all();
        Set<UUID> known = current.stream().map(Category::id).collect(Collectors.toSet());
        var kept = new ArrayList<Category>();
        for (Category category : wanted) {
            UUID id = known.remove(category.id()) ? category.id() : UUID.randomUUID();
            kept.add(new Category(id, new Text(category.name().fr().strip(), category.name().en().strip()), category.formula().strip(),
                    category.drawing()));
        }
        removeFromProjects(known);
        database.sql("delete from category").update();
        for (int i = 0; i < kept.size(); i++) {
            Category category = kept.get(i);
            database.sql("""
                            insert into category (id, name_fr, name_en, formula, drawing, position)
                            values (:id, :french, :english, :formula, :drawing, :position)
                            """)
                    .param("id", category.id())
                    .param("french", category.name().fr())
                    .param("english", category.name().en())
                    .param("formula", category.formula())
                    .param("drawing", category.drawing().name())
                    .param("position", i + 1)
                    .update();
        }
        if (!kept.equals(current)) {
            journal.record(JournalAction.SETTINGS_CHANGED, device, "Catégories des projets");
            changes.record();
        }
        return kept;
    }

    private void removeFromProjects(Set<UUID> removed) {
        if (removed.isEmpty()) {
            return;
        }
        List<Project> projects = store.lockAll();
        List<String> blocked = projects.stream()
                .filter(project -> isOrphan(project.draft(), removed) || isOrphan(project.published(), removed))
                .map(project -> project.draft().title().fr().isBlank() ? "Projet sans titre" : project.draft().title().fr())
                .toList();
        if (!blocked.isEmpty()) {
            throw new RefusedChangeException(RefusedChangeException.Reason.ONLY_CATEGORY, blocked);
        }
        for (Project project : projects) {
            store.changeCategories(project, content -> content.withCategories(without(content, removed)));
        }
    }

    private static boolean isOrphan(ProjectContent content, Set<UUID> removed) {
        return content != null && !content.categories().isEmpty() && removed.containsAll(content.categories());
    }

    private static List<UUID> without(ProjectContent content, Set<UUID> removed) {
        var kept = new HashSet<>(content.categories());
        kept.removeAll(removed);
        return content.categories().stream().filter(kept::contains).toList();
    }

    private static Category read(ResultSet row, int number) throws SQLException {
        return new Category(row.getObject("id", UUID.class), new Text(row.getString("name_fr"), row.getString("name_en")), row.getString("formula"),
                Drawing.valueOf(row.getString("drawing")));
    }
}

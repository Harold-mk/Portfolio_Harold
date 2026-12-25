package dev.harold.portfolio.core.project;

import dev.harold.portfolio.core.Dates;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Les projets dans la base. Le brouillon et la copie en ligne y sont écrits en JSON. */
@Component
class ProjectStore {

    /** Du plus récent au plus ancien, selon la date du projet (V-10). */
    private static final Comparator<Project> RECENT_FIRST = Comparator
            .comparing((Project project) -> (project.published() == null ? project.draft() : project.published()).month())
            .thenComparing(Project::createdAt)
            .reversed();

    private final JdbcClient database;
    private final JsonMapper json;

    ProjectStore(JdbcClient database, JsonMapper json) {
        this.database = database;
        this.json = json;
    }

    List<Project> all() {
        return database.sql("select * from project").query(this::read).list().stream().sorted(RECENT_FIRST).toList();
    }

    /** Garde tous les projets pour cette action : deux mises en ligne ne se croisent pas. */
    List<Project> lockAll() {
        return database.sql("select * from project order by id for update").query(this::read).list();
    }

    Optional<Project> find(UUID id) {
        return database.sql("select * from project where id = :id").param("id", id).query(this::read).optional();
    }

    Project lock(UUID id) {
        return database.sql("select * from project where id = :id for update").param("id", id).query(this::read).optional().orElseThrow();
    }

    void insert(Project project) {
        database.sql("""
                        insert into project (id, draft, home_choice, version, created_at, changed_at)
                        values (:id, cast(:draft as jsonb), :homeChoice, :version, :createdAt, :changedAt)
                        """)
                .param("id", project.id())
                .param("draft", write(project.draft()))
                .param("homeChoice", project.homeChoice())
                .param("version", project.version())
                .param("createdAt", Dates.toDatabase(project.createdAt()))
                .param("changedAt", Dates.toDatabase(project.changedAt()))
                .update();
    }

    void update(Project project) {
        database.sql("""
                        update project
                           set draft = cast(:draft as jsonb), published = cast(:published as jsonb), slug_fr = :slugFr, slug_en = :slugEn,
                               home_place = :homePlace, home_choice = :homeChoice, version = :version, changed_at = :changedAt
                         where id = :id
                        """)
                .param("id", project.id())
                .param("draft", write(project.draft()))
                .param("published", write(project.published()))
                .param("slugFr", project.slugFr())
                .param("slugEn", project.slugEn())
                .param("homePlace", project.homePlace())
                .param("homeChoice", project.homeChoice())
                .param("version", project.version())
                .param("changedAt", Dates.toDatabase(project.changedAt()))
                .update();
    }

    void changeCategories(Project project, UnaryOperator<ProjectContent> change) {
        var changed = new Project(project.id(), change.apply(project.draft()), project.published() == null ? null : change.apply(project.published()),
                project.slugFr(), project.slugEn(), project.homePlace(), project.homeChoice(), project.version(), project.createdAt(), project.changedAt());
        if (!changed.equals(project)) {
            update(changed);
        }
    }

    void changeHomePlace(UUID id, int place) {
        database.sql("update project set home_place = :place where id = :id").param("id", id).param("place", place).update();
    }

    void delete(UUID id) {
        database.sql("delete from project where id = :id").param("id", id).update();
    }

    private String write(ProjectContent content) {
        return content == null ? null : json.writeValueAsString(content);
    }

    private Project read(ResultSet row, int number) throws SQLException {
        String published = row.getString("published");
        return new Project(row.getObject("id", UUID.class), json.readValue(row.getString("draft"), ProjectContent.class),
                published == null ? null : json.readValue(published, ProjectContent.class), row.getString("slug_fr"), row.getString("slug_en"),
                row.getInt("home_place"), row.getObject("home_choice", Integer.class), row.getInt("version"),
                Dates.fromDatabase(row, "created_at"), Dates.fromDatabase(row, "changed_at"));
    }
}

package dev.harold.portfolio.core.article;

import dev.harold.portfolio.core.Dates;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Les articles dans la base. Le brouillon et la copie en ligne y sont écrits en JSON. */
@Component
class ArticleStore {

    /** Du plus récent au plus ancien. Un brouillon jamais mis en ligne compte à sa création. */
    private static final Comparator<Article> RECENT_FIRST = Comparator
            .comparing((Article article) -> article.publishedAt() == null ? article.createdAt() : article.publishedAt())
            .thenComparing(Article::createdAt)
            .reversed();

    private final JdbcClient database;
    private final JsonMapper json;

    ArticleStore(JdbcClient database, JsonMapper json) {
        this.database = database;
        this.json = json;
    }

    List<Article> all() {
        return database.sql("select * from article").query(this::read).list().stream().sorted(RECENT_FIRST).toList();
    }

    /** Garde tous les articles pour cette action : deux mises en ligne ne prennent pas la même adresse. */
    List<Article> lockAll() {
        return database.sql("select * from article order by id for update").query(this::read).list();
    }

    Optional<Article> find(UUID id) {
        return database.sql("select * from article where id = :id").param("id", id).query(this::read).optional();
    }

    Article lock(UUID id) {
        return database.sql("select * from article where id = :id for update").param("id", id).query(this::read).optional().orElseThrow();
    }

    Set<String> slugs() {
        return Set.copyOf(database.sql("select slug from article where slug is not null").query(String.class).list());
    }

    void insert(Article article) {
        database.sql("""
                        insert into article (id, draft, version, created_at, changed_at)
                        values (:id, cast(:draft as jsonb), :version, :createdAt, :changedAt)
                        """)
                .param("id", article.id())
                .param("draft", write(article.draft()))
                .param("version", article.version())
                .param("createdAt", Dates.toDatabase(article.createdAt()))
                .param("changedAt", Dates.toDatabase(article.changedAt()))
                .update();
    }

    void update(Article article) {
        database.sql("""
                        update article
                           set draft = cast(:draft as jsonb), published = cast(:published as jsonb), slug = :slug, published_at = :publishedAt,
                               version = :version, changed_at = :changedAt
                         where id = :id
                        """)
                .param("id", article.id())
                .param("draft", write(article.draft()))
                .param("published", write(article.published()))
                .param("slug", article.slug())
                .param("publishedAt", article.publishedAt() == null ? null : Dates.toDatabase(article.publishedAt()))
                .param("version", article.version())
                .param("changedAt", Dates.toDatabase(article.changedAt()))
                .update();
    }

    void changeTags(Article article, UnaryOperator<ArticleContent> change) {
        var changed = new Article(article.id(), change.apply(article.draft()), article.published() == null ? null : change.apply(article.published()),
                article.slug(), article.publishedAt(), article.version(), article.createdAt(), article.changedAt());
        if (!changed.equals(article)) {
            update(changed);
        }
    }

    void delete(UUID id) {
        database.sql("delete from article where id = :id").param("id", id).update();
    }

    private String write(ArticleContent content) {
        return content == null ? null : json.writeValueAsString(content);
    }

    private Article read(ResultSet row, int number) throws SQLException {
        String published = row.getString("published");
        return new Article(row.getObject("id", UUID.class), json.readValue(row.getString("draft"), ArticleContent.class),
                published == null ? null : json.readValue(published, ArticleContent.class), row.getString("slug"),
                Dates.fromDatabase(row, "published_at"), row.getInt("version"), Dates.fromDatabase(row, "created_at"), Dates.fromDatabase(row, "changed_at"));
    }
}

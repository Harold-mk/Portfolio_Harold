package dev.harold.portfolio.core.page;

import dev.harold.portfolio.core.ChangedElsewhereException;
import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.MissingTextsException;
import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Textes des pages (A-03). Le site ne change qu'avec « Mettre à jour » (R-19). */
@Service
public class Pages {

    private final JdbcClient database;
    private final JsonMapper json;
    private final Journal journal;
    private final SiteChanges changes;
    private final Clock clock;

    Pages(JdbcClient database, JsonMapper json, Journal journal, SiteChanges changes, Clock clock) {
        this.database = database;
        this.json = json;
        this.journal = journal;
        this.changes = changes;
        this.clock = clock;
    }

    /** Toutes les pages, dans l'ordre du menu. Une page jamais écrite est vide. */
    public List<Page> all() {
        var written = database.sql("select * from page_text").query(this::read).list().stream().collect(Collectors.toMap(Page::id, Function.identity()));
        return Arrays.stream(EditablePage.values()).map(id -> written.getOrDefault(id, neverWritten(id))).toList();
    }

    public Page get(EditablePage id) {
        return database.sql("select * from page_text where page = :page").param("page", id.name()).query(this::read).optional()
                .orElseGet(() -> neverWritten(id));
    }

    /** Les textes que montre le site, si Harold les a mis en ligne. */
    public Optional<PageContent> online(EditablePage id) {
        return Optional.ofNullable(get(id).published());
    }

    /**
     * Enregistre le brouillon. Le site ne change pas.
     *
     * @param version celle que l'écran connaît
     * @param force   écrase la version d'un autre appareil, après une question
     */
    @Transactional
    public Page save(EditablePage id, int version, PageContent content, boolean force) {
        Page old = lock(id);
        if (!force) {
            checkVersion(old, version);
        }
        return write(new Page(id, content.of(id), old.published(), old.version() + 1, clock.instant()));
    }

    /** Refusé tant qu'un texte est vide ou n'est pas traduit (R-06), ou si une autre page a la même description (Q-05). */
    @Transactional
    public Page publish(EditablePage id, int version, String device) {
        Page old = lock(id);
        checkVersion(old, version);
        List<MissingText> missing = old.missing();
        if (!missing.isEmpty()) {
            throw new MissingTextsException(missing);
        }
        List<String> same = all().stream()
                .filter(other -> other.id() != id && other.published() != null && hasSameDescription(other.published(), old.draft()))
                .map(other -> other.id().title()).toList();
        if (!same.isEmpty()) {
            throw new RefusedChangeException(RefusedChangeException.Reason.SAME_DESCRIPTION, same);
        }
        journal.record(old.published() == null ? JournalAction.CONTENT_PUBLISHED : JournalAction.CONTENT_UPDATED, device, id.title());
        Page published = write(new Page(id, old.draft(), old.draft(), old.version() + 1, clock.instant()));
        changes.record();
        return published;
    }

    /** Une page à la fois change : deux appareils ne se croisent pas, et deux descriptions se comparent sans surprise. */
    private Page lock(EditablePage id) {
        database.sql("lock table page_text in share row exclusive mode").update();
        return get(id);
    }

    private static boolean hasSameDescription(PageContent one, PageContent other) {
        return Arrays.stream(Language.values()).anyMatch(language -> one.text(EditablePage.GOOGLE_DESCRIPTION).in(language).strip()
                .equalsIgnoreCase(other.text(EditablePage.GOOGLE_DESCRIPTION).in(language).strip()));
    }

    private static void checkVersion(Page page, int version) {
        if (page.version() != version) {
            throw new ChangedElsewhereException(page.changedAt());
        }
    }

    private static Page neverWritten(EditablePage id) {
        return new Page(id, PageContent.EMPTY.of(id), null, 0, Instant.EPOCH);
    }

    private Page write(Page page) {
        database.sql("""
                        insert into page_text (page, draft, published, version, changed_at)
                        values (:page, cast(:draft as jsonb), cast(:published as jsonb), :version, :changedAt)
                        on conflict (page) do update
                           set draft = excluded.draft, published = excluded.published, version = excluded.version, changed_at = excluded.changed_at
                        """)
                .param("page", page.id().name())
                .param("draft", json.writeValueAsString(page.draft()))
                .param("published", page.published() == null ? null : json.writeValueAsString(page.published()))
                .param("version", page.version())
                .param("changedAt", Dates.toDatabase(page.changedAt()))
                .update();
        return page;
    }

    private Page read(ResultSet row, int number) throws SQLException {
        EditablePage id = EditablePage.valueOf(row.getString("page"));
        String published = row.getString("published");
        return new Page(id, json.readValue(row.getString("draft"), PageContent.class).of(id),
                published == null ? null : json.readValue(published, PageContent.class).of(id), row.getInt("version"), Dates.fromDatabase(row, "changed_at"));
    }
}

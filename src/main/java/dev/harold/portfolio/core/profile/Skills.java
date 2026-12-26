package dev.harold.portfolio.core.profile;

import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.MissingTextsException;
import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.sql.Types;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Compétences, rangées par domaine (R-21). Elles n'ont pas de brouillon : un changement est aussitôt sur le site. */
@Service
public class Skills {

    private final JdbcClient database;
    private final Journal journal;
    private final SiteChanges changes;

    Skills(JdbcClient database, Journal journal, SiteChanges changes) {
        this.database = database;
        this.journal = journal;
        this.changes = changes;
    }

    public List<Domain> domains() {
        return database.sql("select * from skill_domain order by position")
                .query((row, number) -> new Domain(row.getObject("id", UUID.class), new Text(row.getString("name_fr"), row.getString("name_en")),
                        row.getString("formula")))
                .list();
    }

    /** Dans l'ordre du site, à l'intérieur de chaque domaine. */
    public List<Skill> all() {
        Map<UUID, List<UUID>> projects = database.sql("select * from skill_project")
                .query((row, number) -> Map.entry(row.getObject("skill_id", UUID.class), row.getObject("project_id", UUID.class)))
                .list().stream()
                .collect(Collectors.groupingBy(Map.Entry::getKey, Collectors.mapping(Map.Entry::getValue, Collectors.toList())));
        return database.sql("select * from skill order by position")
                .query((row, number) -> {
                    UUID id = row.getObject("id", UUID.class);
                    return new Skill(id, row.getObject("domain_id", UUID.class), new Text(row.getString("name_fr"), row.getString("name_en")),
                            projects.get(id), row.getObject("article_id", UUID.class));
                })
                .list();
    }

    /** Remplace la liste entière. Un domaine qui contient encore une compétence ne se retire pas. */
    @Transactional
    public void replaceDomains(List<Domain> wanted, String device) {
        lock();
        List<Domain> current = domains();
        var removed = current.stream().map(Domain::id).collect(Collectors.toCollection(HashSet::new));
        var kept = new ArrayList<Domain>();
        for (Domain domain : wanted) {
            UUID id = removed.remove(domain.id()) ? domain.id() : UUID.randomUUID();
            kept.add(new Domain(id, domain.name(), domain.formula()));
        }
        List<String> left = all().stream().filter(skill -> removed.contains(skill.domain())).map(skill -> skill.name().fr()).toList();
        if (!left.isEmpty()) {
            throw new RefusedChangeException(RefusedChangeException.Reason.DOMAIN_IN_USE, left);
        }
        removed.forEach(id -> database.sql("delete from skill_domain where id = :id").param("id", id).update());
        for (int i = 0; i < kept.size(); i++) {
            database.sql("""
                            insert into skill_domain (id, name_fr, name_en, formula, position) values (:id, :french, :english, :formula, :position)
                            on conflict (id) do update set name_fr = :french, name_en = :english, formula = :formula, position = :position
                            """)
                    .param("id", kept.get(i).id())
                    .param("french", kept.get(i).name().fr())
                    .param("english", kept.get(i).name().en())
                    .param("formula", kept.get(i).formula())
                    .param("position", i)
                    .update();
        }
        if (!kept.equals(current)) {
            journal.record(JournalAction.SETTINGS_CHANGED, device, "Domaines de compétences");
            changes.record();
        }
    }

    /**
     * Ajoute une compétence, ou change celle qui a le même identifiant.
     *
     * @param place sa place dans son domaine, à partir de zéro
     */
    @Transactional
    public void save(Skill skill, int place, String device) {
        var missing = new ArrayList<MissingText>();
        MissingText.check(missing, "name", skill.name());
        if (!missing.isEmpty()) {
            throw new MissingTextsException(missing);
        }
        lock();
        domains().stream().filter(domain -> domain.id().equals(skill.domain())).findFirst().orElseThrow();
        boolean isNew = skill.id() == null;
        UUID id = isNew ? UUID.randomUUID() : find(skill.id()).id();
        database.sql("""
                        insert into skill (id, domain_id, name_fr, name_en, article_id, position)
                        values (:id, :domain, :french, :english, (select article.id from article where article.id = :article), 0)
                        on conflict (id) do update set domain_id = :domain, name_fr = :french, name_en = :english, article_id = excluded.article_id
                        """)
                .param("id", id)
                .param("domain", skill.domain())
                .param("french", skill.name().fr())
                .param("english", skill.name().en())
                .param("article", skill.article(), Types.OTHER)
                .update();
        database.sql("delete from skill_project where skill_id = :id").param("id", id).update();
        // Un projet ou un article supprimé entre-temps n'est plus dans la base : son lien est oublié.
        skill.projects().forEach(project -> database
                .sql("insert into skill_project (skill_id, project_id) select :id, project.id from project where project.id = :project")
                .param("id", id).param("project", project).update());
        moveTo(id, skill.domain(), place);
        journal.record(isNew ? JournalAction.CONTENT_PUBLISHED : JournalAction.CONTENT_UPDATED, device, skill.name().fr());
        changes.record();
    }

    @Transactional
    public void delete(UUID id, String device) {
        Skill skill = find(id);
        database.sql("delete from skill where id = :id").param("id", id).update();
        journal.record(JournalAction.CONTENT_DELETED, device, skill.name().fr());
        changes.record();
    }

    private Skill find(UUID id) {
        return all().stream().filter(skill -> skill.id().equals(id)).findFirst().orElseThrow();
    }

    private void moveTo(UUID id, UUID domain, int place) {
        var order = all().stream().filter(skill -> skill.domain().equals(domain)).map(Skill::id).collect(Collectors.toCollection(ArrayList::new));
        order.remove(id);
        order.add(Math.clamp(place, 0, order.size()), id);
        for (int i = 0; i < order.size(); i++) {
            database.sql("update skill set position = :position where id = :id").param("position", i).param("id", order.get(i)).update();
        }
    }

    /** Deux changements faits en même temps passent l'un après l'autre. */
    private void lock() {
        database.sql("lock table skill_domain, skill in share row exclusive mode").update();
    }
}

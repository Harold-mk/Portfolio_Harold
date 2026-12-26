package dev.harold.portfolio.core.project;

import dev.harold.portfolio.core.ChangedElsewhereException;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.Links;
import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.MissingTextsException;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.Slugs;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import dev.harold.portfolio.core.media.Image;
import dev.harold.portfolio.core.media.ImageUsers;
import dev.harold.portfolio.core.media.Images;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Projets (A-03, A-06, U-10). Le site ne montre que ce qui a été mis en ligne (R-19). */
@Service
public class Projects implements ImageUsers {

    private static final int HOME_PLACES = 3;

    /** @param leftHome le projet que cette mise en ligne fait sortir de l'accueil, par son titre, ou rien */
    public record Publication(Project project, Text leftHome) {
    }

    private final ProjectStore store;
    private final Categories categories;
    private final Images images;
    private final Journal journal;
    private final SiteChanges changes;
    private final Clock clock;

    Projects(ProjectStore store, Categories categories, Images images, Journal journal, SiteChanges changes, Clock clock) {
        this.store = store;
        this.categories = categories;
        this.images = images;
        this.journal = journal;
        this.changes = changes;
        this.clock = clock;
    }

    /** Du plus récent au plus ancien, brouillons compris. */
    public List<Project> all() {
        return store.all();
    }

    public Project get(UUID id) {
        return store.find(id).orElseThrow();
    }

    /** Ce que voient les visiteurs, du plus récent au plus ancien. */
    public List<Project> online() {
        return store.all().stream().filter(project -> project.published() != null).toList();
    }

    @Transactional
    public Project create(ProjectContent content, Integer homeChoice) {
        var now = clock.instant();
        var project = new Project(UUID.randomUUID(), known(content), null, null, null, 0, homeChoice, 1, now, now);
        store.insert(project);
        return get(project.id());
    }

    /**
     * Enregistre le brouillon. Le site ne change pas.
     *
     * @param version celle que l'écran connaît
     * @param force   écrase la version d'un autre appareil, après une question
     */
    @Transactional
    public Project save(UUID id, int version, ProjectContent content, Integer homeChoice, boolean force) {
        Project old = store.lock(id);
        if (!force) {
            checkVersion(old, version);
        }
        Integer choice = homeChoice != null && homeChoice == old.homePlace() ? null : homeChoice;
        store.update(new Project(id, known(content), old.published(), old.slugFr(), old.slugEn(), old.homePlace(), choice, old.version() + 1,
                old.createdAt(), clock.instant()));
        return get(id);
    }

    /** Met le brouillon en ligne, avec sa place sur l'accueil. Refusé tant qu'une langue manque (R-06). */
    @Transactional
    public Publication publish(UUID id, int version, String device) {
        List<Project> all = store.lockAll();
        Project old = all.stream().filter(project -> project.id().equals(id)).findFirst().orElseThrow();
        checkVersion(old, version);
        List<MissingText> missing = missing(old.draft());
        if (!missing.isEmpty()) {
            throw new MissingTextsException(missing);
        }
        store.update(new Project(id, old.draft(), old.draft(), futureSlug(old, Language.FRENCH, all), futureSlug(old, Language.ENGLISH, all),
                old.homePlace(), null, old.version() + 1, old.createdAt(), clock.instant()));
        Text leftHome = old.homeChoice() == null ? null : place(old, old.homeChoice(), all);
        journal.record(old.published() == null ? JournalAction.CONTENT_PUBLISHED : JournalAction.CONTENT_UPDATED, device, name(old));
        changes.record();
        return new Publication(get(id), leftHome);
    }

    /** V-13 : le projet redevient un brouillon. Il garde ses adresses, et perd sa place sur l'accueil. */
    @Transactional
    public Project withdraw(UUID id, String device) {
        List<Project> all = store.lockAll();
        Project old = all.stream().filter(project -> project.id().equals(id)).findFirst().orElseThrow();
        if (old.published() != null) {
            store.update(new Project(id, old.draft(), null, old.slugFr(), old.slugEn(), 0, null, old.version() + 1, old.createdAt(), clock.instant()));
            place(old, 0, all);
            journal.record(JournalAction.CONTENT_WITHDRAWN, device, name(old));
            changes.record();
        }
        return get(id);
    }

    /** V-07 : définitif. Ses images restent dans les médias. */
    @Transactional
    public void delete(UUID id, String device) {
        List<Project> all = store.lockAll();
        Project old = all.stream().filter(project -> project.id().equals(id)).findFirst().orElseThrow();
        place(old, 0, all);
        store.delete(id);
        journal.record(JournalAction.CONTENT_DELETED, device, name(old));
        if (old.published() != null) {
            changes.record();
        }
    }

    /** Les adresses du projet, ou celles qu'il aurait s'il était mis en ligne maintenant. */
    public String futureSlug(Project project, Language language) {
        return futureSlug(project, language, store.all());
    }

    /** Ce qui manque pour aller en ligne, dans l'ordre de la page. */
    public List<MissingText> missing(ProjectContent content) {
        var missing = new ArrayList<MissingText>();
        if (content.image() != null) {
            images.find(content.image()).map(Image::description).ifPresent(text -> MissingText.check(missing, "image", text));
        }
        MissingText.check(missing, "title", content.title());
        MissingText.check(missing, "phrase", content.phrase());
        if (content.categories().isEmpty()) {
            missing.add(new MissingText("categories", Language.FRENCH));
        }
        if (content.yearMonth().isEmpty()) {
            missing.add(new MissingText("month", Language.FRENCH));
        }
        MissingText.checkOptional(missing, "duration", content.duration());
        MissingText.checkOptional(missing, "role", content.role());
        MissingText.checkOptional(missing, "part", content.part());
        checkLink(missing, "demo", content.demo());
        checkLink(missing, "code", content.code());
        MissingText.check(missing, "problem", content.problem());
        for (int i = 0; i < content.steps().size(); i++) {
            MissingText.check(missing, "steps." + i + ".title", content.steps().get(i).title());
            MissingText.check(missing, "steps." + i + ".text", content.steps().get(i).text());
        }
        MissingText.check(missing, "solution", content.solution());
        for (int i = 0; i < content.measures().size(); i++) {
            MissingText.check(missing, "measures." + i + ".value", content.measures().get(i).value());
            MissingText.check(missing, "measures." + i + ".label", content.measures().get(i).label());
        }
        for (int i = 0; i < content.views().size(); i++) {
            MissingText.check(missing, "views." + i + ".caption", content.views().get(i).caption());
            MissingText.check(missing, "views." + i + ".description", content.views().get(i).description());
        }
        return missing;
    }

    @Override
    public Map<UUID, List<String>> imageUses() {
        var uses = new HashMap<UUID, List<String>>();
        for (Project project : store.all()) {
            contents(project).flatMap(ProjectContent::images).distinct()
                    .forEach(image -> uses.computeIfAbsent(image, unused -> new ArrayList<>()).add(name(project)));
        }
        return uses;
    }

    /** SEC-13 : les images que le site a le droit de montrer. */
    @Override
    public Set<UUID> onlineImages() {
        return online().stream().flatMap(project -> project.published().images()).collect(Collectors.toSet());
    }

    private static Stream<ProjectContent> contents(Project project) {
        return Stream.of(Optional.of(project.draft()), Optional.ofNullable(project.published())).flatMap(Optional::stream);
    }

    private static String name(Project project) {
        String title = project.draft().title().fr();
        return title.isBlank() ? "Projet sans titre" : title.strip();
    }

    private static void checkLink(List<MissingText> missing, String field, String link) {
        if (ProjectContent.isWritten(link) && !Links.isSafe(link)) {
            missing.add(new MissingText(field, Language.FRENCH));
        }
    }

    private static void checkVersion(Project project, int version) {
        if (project.version() != version) {
            throw new ChangedElsewhereException(project.changedAt());
        }
    }

    /** Une catégorie supprimée depuis un autre appareil disparaît du brouillon. */
    private ProjectContent known(ProjectContent content) {
        Set<UUID> existing = categories.byId().keySet();
        return content.withCategories(content.categories().stream().filter(existing::contains).toList());
    }

    private static String futureSlug(Project project, Language language, List<Project> all) {
        if (project.slug(language) != null) {
            return project.slug(language);
        }
        Set<String> taken = all.stream().map(other -> other.slug(language)).filter(slug -> slug != null).collect(Collectors.toSet());
        String slug = Slugs.of(project.draft().title().in(language), language == Language.FRENCH ? "projet" : "project");
        return Slugs.free(slug, taken::contains);
    }

    /** Le projet prend cette place, les autres se décalent et le quatrième quitte l'accueil. Zéro le retire. */
    private Text place(Project project, int place, List<Project> all) {
        List<Project> home = all.stream()
                .filter(other -> other.homePlace() > 0 && !other.id().equals(project.id()))
                .sorted(Comparator.comparingInt(Project::homePlace))
                .collect(Collectors.toCollection(ArrayList::new));
        if (place > 0) {
            home.add(Math.min(place - 1, home.size()), project);
        }
        Map<UUID, Integer> places = home.stream().limit(HOME_PLACES).collect(Collectors.toMap(Project::id, other -> home.indexOf(other) + 1));
        Stream.concat(all.stream(), Stream.of(project)).collect(Collectors.toMap(Project::id, Function.identity(), (first, second) -> first))
                .values().forEach(other -> store.changeHomePlace(other.id(), places.getOrDefault(other.id(), 0)));
        return home.size() > HOME_PLACES ? home.getLast().draft().title() : null;
    }
}

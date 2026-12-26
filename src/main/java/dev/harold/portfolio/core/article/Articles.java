package dev.harold.portfolio.core.article;

import dev.harold.portfolio.core.ChangedElsewhereException;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.MissingText;
import dev.harold.portfolio.core.MissingTextsException;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.Slugs;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import dev.harold.portfolio.core.media.ImageUsers;
import dev.harold.portfolio.core.media.Images;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Articles (A-03, A-04, U-10). Le site ne montre que ce qui a été mis en ligne (R-19). */
@Service
public class Articles implements ImageUsers {

    /** R-20 : le dernier article porte la mention « nouveau » pendant ce temps. */
    private static final Duration NEW = Duration.ofDays(14);

    private final ArticleStore store;
    private final Tags tags;
    private final Images images;
    private final Journal journal;
    private final SiteChanges changes;
    private final Clock clock;

    Articles(ArticleStore store, Tags tags, Images images, Journal journal, SiteChanges changes, Clock clock) {
        this.store = store;
        this.tags = tags;
        this.images = images;
        this.journal = journal;
        this.changes = changes;
        this.clock = clock;
    }

    /** Du plus récent au plus ancien, brouillons compris. */
    public List<Article> all() {
        return store.all();
    }

    public Article get(UUID id) {
        return store.find(id).orElseThrow();
    }

    /** Ce que voient les visiteurs, du plus récent au plus ancien. */
    public List<Article> online() {
        return store.all().stream().filter(article -> article.published() != null).toList();
    }

    /** R-20. @param online les articles en ligne, du plus récent au plus ancien */
    public boolean isNew(Article article, List<Article> online) {
        return !online.isEmpty() && online.getFirst().id().equals(article.id()) && clock.instant().isBefore(article.publishedAt().plus(NEW));
    }

    /** Le moment où la mention « nouveau » s'efface, ou rien si aucun article ne la porte. */
    public Optional<Instant> endOfNew(List<Article> online) {
        return online.stream().findFirst().map(last -> last.publishedAt().plus(NEW)).filter(end -> clock.instant().isBefore(end));
    }

    @Transactional
    public Article create(ArticleContent content) {
        var now = clock.instant();
        var article = new Article(UUID.randomUUID(), known(content), null, null, null, 1, now, now);
        store.insert(article);
        return get(article.id());
    }

    /**
     * Enregistre le brouillon. Le site ne change pas.
     *
     * @param version celle que l'écran connaît
     * @param force   écrase la version d'un autre appareil, après une question
     */
    @Transactional
    public Article save(UUID id, int version, ArticleContent content, boolean force) {
        Article old = store.lock(id);
        if (!force) {
            checkVersion(old, version);
        }
        store.update(new Article(id, known(content), old.published(), old.slug(), old.publishedAt(), old.version() + 1, old.createdAt(), clock.instant()));
        return get(id);
    }

    /** Met le brouillon en ligne. Refusé tant qu'il manque quelque chose. */
    @Transactional
    public Article publish(UUID id, int version, String device) {
        List<Article> all = store.lockAll();
        Article old = find(all, id);
        checkVersion(old, version);
        List<MissingText> missing = missing(old.draft());
        if (!missing.isEmpty()) {
            throw new MissingTextsException(missing);
        }
        Instant now = clock.instant();
        store.update(new Article(id, old.draft(), old.draft(), futureSlug(old), old.publishedAt() == null ? now : old.publishedAt(), old.version() + 1,
                old.createdAt(), now));
        journal.record(old.published() == null ? JournalAction.CONTENT_PUBLISHED : JournalAction.CONTENT_UPDATED, device, old.name());
        changes.record();
        return get(id);
    }

    /** V-13 : l'article redevient un brouillon. Il garde son adresse et sa date. */
    @Transactional
    public Article withdraw(UUID id, String device) {
        Article old = store.lock(id);
        if (old.published() != null) {
            store.update(new Article(id, old.draft(), null, old.slug(), old.publishedAt(), old.version() + 1, old.createdAt(), clock.instant()));
            journal.record(JournalAction.CONTENT_WITHDRAWN, device, old.name());
            changes.record();
        }
        return get(id);
    }

    /** V-07 : définitif. Ses images restent dans les médias. */
    @Transactional
    public void delete(UUID id, String device) {
        Article old = store.lock(id);
        store.delete(id);
        journal.record(JournalAction.CONTENT_DELETED, device, old.name());
        if (old.published() != null) {
            changes.record();
        }
    }

    /** La fin de son adresse, ou celle qu'il aurait s'il était mis en ligne maintenant. */
    public String futureSlug(Article article) {
        return article.slug() == null ? Slugs.free(Slugs.of(article.draft().title(), "article"), store.slugs()::contains) : article.slug();
    }

    /** Ce qui manque pour aller en ligne, dans l'ordre de la page. Un article n'a pas besoin de l'anglais (R-06). */
    public List<MissingText> missing(ArticleContent content) {
        var missing = new ArrayList<String>();
        if (content.cover() == null) {
            missing.add("cover");
        } else if (!isDescribed(content.cover())) {
            missing.add("cover.description");
        }
        if (content.title().isBlank()) {
            missing.add("title");
        }
        if (content.phrase().isBlank()) {
            missing.add("phrase");
        }
        if (content.tags().isEmpty()) {
            missing.add("tags");
        }
        if (content.blocks().stream().noneMatch(block -> block instanceof Block.Paragraph && !block.isEmpty())) {
            missing.add("text");
        }
        for (int i = 0; i < content.blocks().size(); i++) {
            missing.addAll(missing(content.blocks().get(i), "blocks." + i + "."));
        }
        return missing.stream().map(field -> new MissingText(field, Language.FRENCH)).toList();
    }

    private List<String> missing(Block block, String place) {
        if (block.isEmpty()) {
            return List.of();
        }
        return switch (block) {
            case Block.Formula formula when formula.spoken().isBlank() -> List.of(place + "spoken");
            case Block.Chart chart when chart.spoken().isBlank() -> List.of(place + "spoken");
            case Block.Pictures(List<Block.Pictures.Picture> pictures, String ignored) -> {
                var missing = new ArrayList<String>();
                if (pictures.stream().anyMatch(picture -> picture.image() == null)) {
                    missing.add(place + "pictures");
                }
                if (pictures.stream().map(Block.Pictures.Picture::image).filter(Objects::nonNull).anyMatch(image -> !isDescribed(image))) {
                    missing.add(place + "description");
                }
                yield missing;
            }
            default -> List.of();
        };
    }

    /** La description française suffit : l'article est en français. */
    private boolean isDescribed(UUID image) {
        return images.find(image).filter(found -> found.description().fr().isBlank()).isEmpty();
    }

    @Override
    public Map<UUID, List<String>> imageUses() {
        var uses = new HashMap<UUID, List<String>>();
        for (Article article : store.all()) {
            Stream.of(Optional.of(article.draft()), Optional.ofNullable(article.published())).flatMap(Optional::stream).flatMap(ArticleContent::images).distinct()
                    .forEach(image -> uses.computeIfAbsent(image, unused -> new ArrayList<>()).add(article.name()));
        }
        return uses;
    }

    /** SEC-13 : les images que le site a le droit de montrer. */
    @Override
    public Set<UUID> onlineImages() {
        return online().stream().flatMap(article -> article.published().images()).collect(Collectors.toSet());
    }

    private static Article find(List<Article> all, UUID id) {
        return all.stream().filter(article -> article.id().equals(id)).findFirst().orElseThrow();
    }

    private static void checkVersion(Article article, int version) {
        if (article.version() != version) {
            throw new ChangedElsewhereException(article.changedAt());
        }
    }

    /** SEC-07 : ce qui entre dans la base est déjà nettoyé. Une étiquette supprimée depuis un autre appareil disparaît du brouillon. */
    private ArticleContent known(ArticleContent content) {
        Set<UUID> existing = tags.all().stream().map(Tag::id).collect(Collectors.toSet());
        return content.cleaned().withTags(content.tags().stream().filter(existing::contains).toList());
    }
}

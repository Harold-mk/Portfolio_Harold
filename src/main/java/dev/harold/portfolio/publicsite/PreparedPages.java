package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.SiteChanges.SiteChanged;
import dev.harold.portfolio.core.media.CurriculumVitae.Document;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.thymeleaf.context.Context;

/**
 * Les pages du site, prêtes avant d'être demandées (R-08). Elles restent en mémoire : une visite ne lit pas la base.
 * Un changement les refait toutes, car un projet paraît sur plusieurs pages. En choisir une partie laisserait un oubli en ligne.
 */
@Component
@ConditionalOnWebApplication
class PreparedPages {

    /**
     * @param etag    l'empreinte de la page : un navigateur qui l'a déjà ne la reçoit pas une deuxième fois
     * @param shared  le nom de l'image de son lien partagé, si elle a la sienne
     * @param context ce qui a rempli la page, si elle répond à un formulaire
     */
    record PreparedPage(byte[] html, String etag, Optional<String> shared, Optional<Context> context) {

        /** SEC-11 : une page qui porte un formulaire reçoit une marque neuve à chaque visite. Le reste ne change pas. */
        boolean isMarked() {
            return context.isPresent();
        }

        byte[] marked(String mark) {
            byte[] page = html.clone();
            byte[] written = mark.getBytes(StandardCharsets.US_ASCII);
            System.arraycopy(written, 0, page, placeOfMark(), written.length);
            return page;
        }

        private int placeOfMark() {
            byte[] blank = SitePages.BLANK_MARK.getBytes(StandardCharsets.US_ASCII);
            for (int i = 0; i <= html.length - blank.length; i++) {
                if (Arrays.equals(html, i, i + blank.length, blank, 0, blank.length)) {
                    return i;
                }
            }
            throw new IllegalStateException("Cette page n'a pas de place pour sa marque");
        }
    }

    /**
     * Le site à un instant. Il change d'un seul coup : un visiteur ne voit jamais une moitié de changement.
     *
     * @param change  le numéro du dernier changement que montrent ces pages
     * @param images  les images que ces pages peuvent montrer
     * @param missing les pages qui n'ont encore jamais pu être préparées
     * @param failed  une page au moins montre une ancienne version
     * @param until   le moment où ces pages ne sont plus justes, même sans changement (R-20)
     * @param map     le plan du site (Q-05)
     */
    private record Site(long change, Map<String, PreparedPage> pages, Set<String> images, Optional<Document> cv, Set<String> missing, boolean failed,
                        Optional<Instant> until, Optional<String> map) {
    }

    private static final Logger LOG = LoggerFactory.getLogger(PreparedPages.class);

    private final PublicPages source;
    private final SiteChanges changes;
    private final Clock clock;
    private volatile Site site = new Site(-1, Map.of(), Set.of(), Optional.empty(), Set.of(), true, Optional.empty(), Optional.empty());

    PreparedPages(PublicPages source, SiteChanges changes, Clock clock) {
        this.source = source;
        this.changes = changes;
        this.clock = clock;
    }

    /** @throws IllegalStateException si cette page existe, mais n'a jamais pu être préparée */
    Optional<PreparedPage> find(String path) {
        if (site.pages().isEmpty() || site.missing().contains(path)) {
            prepare();
        }
        if (site.missing().contains(path) || site.change() < 0) {
            throw new IllegalStateException("La page " + path + " ne peut pas être préparée");
        }
        return Optional.ofNullable(site.pages().get(path));
    }

    /** SEC-13, SEC-17 : le nom d'une image en ligne, tel que le site l'a gardé. Celui qui a été reçu ne sert qu'à le trouver. */
    Optional<String> image(String asked) {
        return site.images().stream().filter(asked::equals).findFirst();
    }

    Optional<Document> cv() {
        return site.cv();
    }

    /** Vide tant qu'il n'a jamais pu être écrit. */
    Optional<String> map() {
        if (site.map().isEmpty()) {
            prepare();
        }
        return site.map();
    }

    @EventListener(ApplicationReadyEvent.class)
    void prepareFirst() {
        prepare();
    }

    /** Harold voit « Le site est à jour » quand ses pages le sont vraiment. Plusieurs changements arrivés ensemble se préparent en une fois. */
    @TransactionalEventListener(classes = SiteChanged.class, fallbackExecution = true)
    void follow() {
        prepareIfChanged();
    }

    /**
     * Une commande lancée à part, une page qui a échoué, ou une mention « nouveau » qui a fait son temps.
     * Il attend la fin d'une préparation en cours avant de regarder : elle montre peut-être déjà ce changement.
     */
    synchronized void prepareIfChanged() {
        if (site.failed() || site.until().filter(end -> !clock.instant().isBefore(end)).isPresent() || site.change() != changes.count()) {
            prepare();
        }
    }

    synchronized void prepare() {
        Site old = site;
        long start = System.nanoTime();
        try {
            // Lu avant les contenus : un changement fait pendant ce temps sera vu la fois suivante.
            long change = changes.count();
            Optional<Instant> until = source.endOfNew();
            var pages = new HashMap<String, PreparedPage>();
            var missing = new HashSet<String>();
            var listed = new HashMap<String, String>();
            boolean failed = false;
            for (PublicPages.Sheet sheet : source.all()) {
                try {
                    PublicPages.Written written = sheet.content().get();
                    byte[] html = written.html().getBytes(StandardCharsets.UTF_8);
                    pages.put(sheet.path(), new PreparedPage(html, etag(html), sheet.shared(), written.context()));
                } catch (RuntimeException failure) {
                    LOG.error("La page {} n'a pas pu être préparée. Sa dernière version reste en ligne.", sheet.path(), failure);
                    failed = true;
                    PreparedPage last = old.pages().get(sheet.path());
                    if (last == null) {
                        missing.add(sheet.path());
                    } else {
                        pages.put(sheet.path(), last);
                    }
                }
                if (sheet.listed() && pages.containsKey(sheet.path())) {
                    listed.put(sheet.path(), new String(pages.get(sheet.path()).html(), StandardCharsets.UTF_8));
                }
            }
            Optional<String> map = old.map();
            try {
                map = Optional.ofNullable(source.map(listed));
            } catch (RuntimeException failure) {
                // Les pages passent d'abord : elles vont en ligne, et le plan suit à l'essai suivant.
                LOG.error("Le plan du site n'a pas pu être écrit. Le dernier reste en ligne.", failure);
                failed = true;
            }
            Set<String> shared = pages.values().stream().flatMap(page -> page.shared().stream()).collect(Collectors.toSet());
            var images = new HashSet<>(source.images());
            images.addAll(shared);
            site = new Site(change, Map.copyOf(pages), Set.copyOf(images), source.cv(), Set.copyOf(missing), failed, until, map);
            source.forgetOthers(shared);
            LOG.info("{} pages préparées en {} ms.", pages.size(), Duration.ofNanos(System.nanoTime() - start).toMillis());
        } catch (RuntimeException failure) {
            LOG.error("Le site n'a pas pu être préparé. Ses dernières pages restent en ligne.", failure);
            site = new Site(old.change(), old.pages(), old.images(), old.cv(), old.missing(), true, old.until(), old.map());
        }
    }

    private static String etag(byte[] html) {
        try {
            // « W/ » : la même page, compressée ou non.
            return "W/\"" + HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(html), 0, 16) + "\"";
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}

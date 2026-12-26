package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.Slugs;
import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.article.Article;
import dev.harold.portfolio.core.article.ArticleContent;
import dev.harold.portfolio.core.article.Articles;
import dev.harold.portfolio.core.article.Block;
import dev.harold.portfolio.core.article.RichText;
import dev.harold.portfolio.core.article.Tag;
import dev.harold.portfolio.core.article.TagDrawing;
import dev.harold.portfolio.core.article.Tags;
import dev.harold.portfolio.core.media.Images;
import dev.harold.portfolio.core.project.Drawing;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import org.springframework.ui.Model;
import tools.jackson.databind.json.JsonMapper;

/** Prépare la page d'un article : la même pour un visiteur et pour l'aperçu de l'administration (A-06). */
@Component
public class ArticlePages {

    /** Le gabarit d'un article. */
    public static final String VIEW = "pages/article";

    /** En dessous, l'article se lit d'un trait : il n'a pas de sommaire. */
    private static final int FEWEST_PARTS = 3;
    private static final String TAKEAWAYS = "Ce qu’il faut retenir";
    /** Les adresses déjà prises dans la page. */
    private static final Set<String> TAKEN = Set.of("contenu", "menu");
    private static final Pattern NUMBER =
            Pattern.compile("[<>≈~]?\\s?[-+−]?\\d[\\d\\s\\u00a0\\u202f]*(?:[.,]\\d+)?(?:[\\s\\u00a0\\u202f]?(?:%|[€$£]|\\p{L}{1,3}))?");

    /** Le temps de lecture d'un article, tant qu'il ne change pas. */
    private record Timed(int version, int minutes) {
    }

    private final Articles articles;
    private final Tags tags;
    private final Images images;
    private final PageFrame frame;
    private final JsonMapper json;
    private final Clock clock;
    private final Map<UUID, Timed> minutes = new ConcurrentHashMap<>();

    ArticlePages(Articles articles, Tags tags, Images images, PageFrame frame, JsonMapper json, Clock clock) {
        this.articles = articles;
        this.tags = tags;
        this.images = images;
        this.frame = frame;
        this.json = json;
        this.clock = clock;
    }

    List<Article> online() {
        return articles.online();
    }

    /** R-20 : le moment où la mention « nouveau » s'efface, ou rien. */
    Optional<Instant> endOfNew() {
        return articles.endOfNew(articles.online());
    }

    /**
     * La page en ligne d'un article publié.
     *
     * @param shared le nom de l'image de son lien partagé, si elle a pu être dessinée
     */
    void fill(Model model, Article article, Language language, Optional<String> shared) {
        ArticleContent content = article.published();
        String title = Typography.french(content.title().strip());
        // Le texte est le même aux deux adresses : la page française est la principale pour un moteur de recherche.
        frame.fill(model, language, SitePage.BLOG, new PageFrame.Head(frame.signed(title, language), Typography.french(content.phrase().strip()),
                Map.of(Language.FRENCH, path(article, Language.FRENCH), Language.ENGLISH, path(article, Language.ENGLISH))));
        model.addAttribute("canonical", path(article, Language.FRENCH));
        shared.ifPresent(name -> model.addAttribute("share", new PageFrame.Share(PublicImageController.FOLDER + name, title)));
        model.addAttribute("article", page(content, article.publishedAt(), language, PublicImageController.FOLDER));
    }

    /**
     * Le brouillon, comme un visiteur le verra.
     *
     * @param folder l'adresse des images dans l'administration : un brouillon peut montrer une image qui n'est pas en ligne
     * @param paths  les adresses de l'aperçu, pour le lien qui change la langue
     */
    public void preview(Model model, Article article, Language language, String folder, Map<Language, String> paths) {
        frame.fillPreview(model, language, SitePage.BLOG, frame.signed(Typography.french(article.name()), language), paths);
        // Un brouillon porte la date du jour : celle qu'il aurait s'il partait maintenant.
        model.addAttribute("article", page(article.draft(), article.publishedAt() == null ? clock.instant() : article.publishedAt(), language, folder));
    }

    /** L'adresse d'un article dans le site. Sa fin est la même dans les deux langues, car son titre reste en français. */
    public String path(Article article, Language language) {
        return SitePage.BLOG.path(language) + "/" + articles.futureSlug(article);
    }

    /** Les articles en ligne, prêts pour une liste, du plus récent au plus ancien. */
    List<ArticleCard> cards(Language language, String folder) {
        Map<UUID, Tag> known = known();
        List<Article> online = articles.online();
        minutes.keySet().retainAll(online.stream().map(Article::id).collect(Collectors.toSet()));
        return online.stream().map(article -> {
            ArticleContent content = article.published();
            LocalDate date = day(article.publishedAt());
            List<Tag> its = content.tags().stream().map(known::get).filter(Objects::nonNull).toList();
            return new ArticleCard(path(article, language), Typography.french(content.title().strip()), Typography.french(content.phrase().strip()), content.tags(),
                    its.stream().map(Tag::name).collect(Collectors.joining(", ")), its.stream().map(Tag::drawing).findFirst().orElse(TagDrawing.LEARNING),
                    date.toString(), Days.alone(date, language), Days.withYear(date, language), minutes(article), articles.isNew(article, online),
                    shot(content.cover(), folder, "").orElse(null));
        }).toList();
    }

    /** La page Blog : le dernier article, les filtres, puis tous les articles rangés par mois. */
    BlogPage blog(Words title, Words phrase, Language language, String folder) {
        List<ArticleCard> cards = cards(language, folder);
        var months = new LinkedHashMap<YearMonth, List<BlogPage.Row>>();
        for (int i = 0; i < cards.size(); i++) {
            months.computeIfAbsent(YearMonth.from(LocalDate.parse(cards.get(i).isoDate())), month -> new ArrayList<>())
                    .add(new BlogPage.Row(cards.get(i), i == 0, i > BlogPage.STEP));
        }
        Set<UUID> used = cards.stream().flatMap(card -> card.kinds().stream()).collect(Collectors.toSet());
        return new BlogPage(title, phrase, tags.all().stream().filter(tag -> used.contains(tag.id())).map(tag -> new BlogPage.Filter(tag.id(), tag.name())).toList(),
                cards.isEmpty() ? null : cards.getFirst(),
                months.entrySet().stream().map(month -> new BlogPage.Month(Months.capitalized(Months.alone(month.getKey(), language), language),
                        String.valueOf(month.getKey().getYear()), month.getValue())).toList());
    }

    /** R-21 : l'adresse de chaque article en ligne, pour les compétences qui y mènent. */
    Map<UUID, String> addresses(Language language) {
        return articles.online().stream().collect(Collectors.toMap(Article::id, article -> path(article, language)));
    }

    /** Ce que montre l'image de son lien partagé (R-22), la même dans les deux langues. */
    ShareImages.Subject shared(Article article) {
        ArticleContent content = article.published();
        Map<UUID, Tag> known = known();
        return new ShareImages.Subject(Typography.french(content.title().strip()),
                content.tags().stream().map(known::get).filter(Objects::nonNull).map(Tag::name).toList(),
                Optional.ofNullable(content.cover()).flatMap(images::find).map(image -> image.picture(Language.FRENCH)).orElse(null), Drawing.PLAIN);
    }

    private int minutes(Article article) {
        return minutes.compute(article.id(), (id, last) -> last != null && last.version() == article.version() ? last
                : new Timed(article.version(), article.published().minutes())).minutes();
    }

    private Map<UUID, Tag> known() {
        return tags.all().stream().collect(Collectors.toMap(Tag::id, Function.identity()));
    }

    private static LocalDate day(Instant instant) {
        return instant.atZone(Dates.PARIS).toLocalDate();
    }

    // ---------- le contenu ----------

    private ArticlePage page(ArticleContent content, Instant published, Language language, String folder) {
        Map<UUID, Tag> known = known();
        LocalDate date = day(published);
        var taken = new HashSet<>(TAKEN);
        List<ArticlePage.Block> blocks = content.blocks().stream().filter(block -> !block.isEmpty()).flatMap(block -> block(block, folder, taken).stream()).toList();
        List<ArticlePage.Part> parts = blocks.stream().flatMap(block -> switch (block) {
            case ArticlePage.Heading(String id, String text) -> Stream.of(new ArticlePage.Part(id, text));
            case ArticlePage.Takeaways(String id, var ignored) -> Stream.of(new ArticlePage.Part(id, TAKEAWAYS));
            default -> Stream.<ArticlePage.Part>empty();
        }).toList();
        return new ArticlePage(Typography.french(content.title().strip()), Typography.french(content.phrase().strip()),
                content.tags().stream().map(known::get).filter(Objects::nonNull).map(tag -> new BlogPage.Filter(tag.id(), tag.name())).toList(), date.toString(),
                Days.withYear(date, language), content.minutes(), shot(content.cover(), folder, "").orElse(null), parts.size() < FEWEST_PARTS ? List.of() : parts, blocks);
    }

    /** Un élément dessiné par le gabarit, ou rien si son image n'existe plus. Le nettoyage est refait ici, juste avant l'affichage (SEC-07). */
    private Optional<ArticlePage.Block> block(Block block, String folder, Set<String> taken) {
        return Optional.ofNullable(switch (block) {
            case Block.Paragraph(String html) -> {
                var phrase = RichText.read(html);
                yield new ArticlePage.Paragraph(RichWords.of(phrase), RichWords.notes(phrase));
            }
            case Block.Heading(String text) -> new ArticlePage.Heading(anchor(text, taken), words(text));
            case Block.Subheading(String text) -> new ArticlePage.Subheading(words(text));
            case Block.Items(Boolean numbered, List<String> items) -> new ArticlePage.Points(numbered, lines(items));
            case Block.Quote(String html, String author) -> new ArticlePage.Quote(RichWords.quoted(RichWords.of(RichText.withoutDefinitions(RichText.read(html)))), words(author));
            case Block.Pictures(List<Block.Pictures.Picture> pictures, String caption) -> pictures(pictures, words(caption), folder);
            case Block.Formula(String ignored, List<Block.Formula.Term> terms, Integer key, String spoken) -> new ArticlePage.Formula(
                    IntStream.range(0, terms.size()).mapToObj(i -> new ArticlePage.Term(RichText.cleanFormula(terms.get(i).mathml()), words(terms.get(i).label()), i == key))
                            .filter(term -> !term.mathml().isEmpty()).toList(), words(spoken));
            case Block.Chart chart -> chart(chart);
            case Block.Table(List<List<String>> rows, String caption) -> table(rows, words(caption));
            case Block.Code(String language, String text) -> new ArticlePage.Code(language.strip(), text.stripTrailing());
            case Block.Takeaways(List<String> items) -> new ArticlePage.Takeaways(anchor(TAKEAWAYS, taken), lines(items));
        });
    }

    private static String words(String text) {
        return Typography.french(text.strip());
    }

    private static List<List<ArticlePage.Piece>> lines(List<String> items) {
        return items.stream().map(line -> RichWords.of(RichText.withoutDefinitions(RichText.read(line)))).filter(line -> !line.isEmpty()).toList();
    }

    private static String anchor(String title, Set<String> taken) {
        String id = Slugs.free(Slugs.of(title, "partie"), taken::contains);
        taken.add(id);
        return id;
    }

    private ArticlePage.Block pictures(List<Block.Pictures.Picture> pictures, String caption, String folder) {
        if (pictures.size() == 1) {
            return shot(pictures.getFirst().image(), folder, caption).map(shot -> new ArticlePage.Picture(shot, caption)).orElse(null);
        }
        List<ArticlePage.Compared> compared = pictures.stream().flatMap(picture -> {
            String name = words(picture.name());
            String value = words(picture.value());
            String legend = Stream.of(name, value).filter(text -> !text.isEmpty()).collect(Collectors.joining(", "));
            return shot(picture.image(), folder, legend).map(shot -> new ArticlePage.Compared(shot, name, value)).stream();
        }).toList();
        return compared.isEmpty() ? null : new ArticlePage.Comparison(compared, caption);
    }

    /** La description française suffit : l'article est en français. */
    private Optional<Shot> shot(UUID id, String folder, String legend) {
        return Optional.ofNullable(id).flatMap(images::find)
                .map(image -> Shot.of(image.picture(Language.FRENCH), folder, Words.of(image.description(), Language.FRENCH), Words.of(new Text(legend, ""), Language.FRENCH)));
    }

    private ArticlePage.Chart chart(Block.Chart chart) {
        List<Block.Chart.Curve> curves = chart.curves().stream().filter(curve -> curve.values().stream().anyMatch(Objects::nonNull)).toList();
        int key = chart.key() >= 0 && chart.key() < chart.curves().size() ? curves.indexOf(chart.curves().get(chart.key())) : Block.NO_KEY;
        var data = new LinkedHashMap<String, Object>();
        data.put("axis", words(chart.axis()));
        data.put("marks", chart.marks().stream().map(ArticlePages::words).toList());
        data.put("curves", curves.stream().map(curve -> new Block.Chart.Curve(words(curve.name()), curve.values())).toList());
        data.put("key", key);
        data.put("spoken", words(chart.spoken()));
        NumberFormat numbers = NumberFormat.getNumberInstance(Locale.FRENCH);
        numbers.setMaximumFractionDigits(6);
        String axis = Months.capitalized(words(chart.axis()), Language.FRENCH);
        return new ArticlePage.Chart(words(chart.title()), json.writeValueAsString(data),
                Stream.concat(Stream.of(axis.isEmpty() ? "Repère" : axis), curves.stream().map(curve -> words(curve.name()))).toList(),
                IntStream.range(0, chart.marks().size()).mapToObj(i -> Stream.concat(Stream.of(words(chart.marks().get(i))), curves.stream().map(curve ->
                        i < curve.values().size() && curve.values().get(i) != null ? numbers.format(curve.values().get(i)) : "–")).toList()).toList(),
                words(chart.caption()), words(chart.spoken()));
    }

    private static ArticlePage.Table table(List<List<String>> rows, String caption) {
        int columns = rows.stream().mapToInt(List::size).max().orElse(0);
        List<List<String>> body = rows.subList(1, rows.size());
        List<Boolean> numbers = IntStream.range(0, columns).mapToObj(column -> {
            List<String> cells = body.stream().map(row -> cell(row, column)).filter(text -> !text.isEmpty()).toList();
            return !cells.isEmpty() && cells.stream().allMatch(text -> NUMBER.matcher(text).matches());
        }).toList();
        Function<List<String>, List<ArticlePage.Cell>> written = row -> IntStream.range(0, columns).mapToObj(column -> new ArticlePage.Cell(cell(row, column), numbers.get(column))).toList();
        return new ArticlePage.Table(written.apply(rows.getFirst()), body.stream().map(written).toList(), caption);
    }

    private static String cell(List<String> row, int column) {
        return column < row.size() ? words(row.get(column)) : "";
    }
}

package dev.harold.portfolio.core.article;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Tout ce que Harold écrit dans un article, en français (B-09). Un champ absent devient un champ vide.
 *
 * @param cover l'image de couverture. Sa description vient de Médias
 */
public record ArticleContent(String title, String phrase, List<UUID> tags, UUID cover, List<Block> blocks) {

    private static final int WORDS_PER_MINUTE = 200;
    private static final Pattern BLANK = Pattern.compile("[\\s\\u00a0\\u202f]+");
    /** Un signe seul, comme « : », n'est pas un mot. */
    private static final Pattern WORD = Pattern.compile(".*[\\p{L}\\p{N}].*");

    public ArticleContent {
        title = title == null ? "" : title;
        phrase = phrase == null ? "" : phrase;
        tags = tags == null ? List.of() : tags.stream().filter(Objects::nonNull).distinct().toList();
        blocks = withTakeawaysLast(blocks == null ? List.of() : blocks.stream().filter(Objects::nonNull).toList());
    }

    ArticleContent withTags(List<UUID> kept) {
        return new ArticleContent(title, phrase, kept, cover, blocks);
    }

    /** SEC-07 : les seules mises en forme permises. */
    ArticleContent cleaned() {
        return new ArticleContent(title, phrase, tags, cover, blocks.stream().map(Block::cleaned).toList());
    }

    /** Les images montrées par l'article. */
    public Stream<UUID> images() {
        return Stream.concat(Stream.ofNullable(cover), blocks.stream().flatMap(block ->
                block instanceof Block.Pictures pictures ? pictures.pictures().stream().map(Block.Pictures.Picture::image).filter(Objects::nonNull) : Stream.empty()));
    }

    /** R-07 : environ 200 mots par minute, arrondi au-dessus, une minute au moins. */
    @JsonIgnore
    public int minutes() {
        long words = blocks.stream().flatMap(Block::read).flatMap(BLANK::splitAsStream).filter(word -> WORD.matcher(word).matches()).count();
        return Math.toIntExact(Math.max(1, Math.ceilDiv(words, WORDS_PER_MINUTE)));
    }

    /** « Ce qu'il faut retenir » ferme l'article, où qu'il ait été écrit. */
    private static List<Block> withTakeawaysLast(List<Block> blocks) {
        List<String> items = blocks.stream().filter(Block.Takeaways.class::isInstance).flatMap(block -> ((Block.Takeaways) block).items().stream()).toList();
        if (blocks.stream().noneMatch(Block.Takeaways.class::isInstance)) {
            return List.copyOf(blocks);
        }
        var ordered = new ArrayList<Block>(blocks.stream().filter(block -> !(block instanceof Block.Takeaways)).toList());
        ordered.add(new Block.Takeaways(items));
        return List.copyOf(ordered);
    }
}

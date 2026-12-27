package dev.harold.portfolio.core.article;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class RichTextTests {

    private static final String FRACTION = "<math data-latex=\"\\frac{a}{b}\"><mfrac><mi>a</mi><mi>b</mi></mfrac></math>";

    @Test
    @DisplayName("SEC-07 : les six mises en forme de l'éditeur sont gardées telles quelles")
    void allowedFormats() {
        for (String html : List.of("Le <strong>pas</strong> est <em>petit</em>.", "<mark>Un modèle apprend de la même façon.</mark>",
                "La <dfn data-word=\"gradient\" data-note=\"la pente du terrain\">descente de gradient</dfn>",
                "<a href=\"https://example.com/a?b=1&amp;c=2\">un lien</a> et <a href=\"/fr/blog/mon-article\">un autre</a>",
                "Chaque valeur devient " + FRACTION + ", sans unité.", "5 &lt; 6 &amp; 7 &gt; 6", "C’est l'e-mail a@b = c + 1")) {
            assertThat(RichText.clean(html)).isEqualTo(html);
        }
    }

    @ParameterizedTest
    @DisplayName("SEC-07 : un texte piégé garde ses mots et perd son piège")
    @ValueSource(strings = {
            "avant<script>alert(1)</script>après", "avant<img src=x onerror=alert(1)>après", "avant<svg onload=alert(1)></svg>après",
            "avant<iframe src=\"https://mal.example\"></iframe>après", "avant<style>body{display:none}</style>après", "<span onclick=\"alert(1)\">avant</span>après",
            "<a href=\"javascript:alert(1)\">avant</a>après", "<a href=\" java\nscript:alert(1)\">avant</a>après", "<a href=\"data:text/html,x\">avant</a>après",
            "<a href=\"//mal.example\">avant</a>après", "<a href=\"/\\mal.example\">avant</a>après", "<a href=\"http://example.com\">avant</a>après",
            "<a href=\"https://qui@mal.example\">avant</a>après", "<a href=\"/api/articles\">avant</a>après", "<form action=\"https://mal.example\">avant<input></form>après",
            "<dfn data-word=\"mot\">avant</dfn>après", "<object data=x></object>avant<!-- <script>alert(1)</script> -->après"})
    void traps(String trap) {
        assertThat(RichText.clean(trap)).isEqualTo("avantaprès");
    }

    @Test
    @DisplayName("SEC-07 : les attributs dangereux partent, la mise en forme reste")
    void dangerousAttributes() {
        assertThat(RichText.clean("<strong style=\"position:fixed\" onmouseover=\"alert(1)\" class=\"x\">gras</strong>")).isEqualTo("<strong>gras</strong>");
        assertThat(RichText.clean("<a href=\"https://example.com/\" target=\"_blank\" onclick=\"alert(1)\">lien</a>")).isEqualTo("<a href=\"https://example.com/\">lien</a>");
        assertThat(RichText.clean("<dfn data-word='\"&gt;&lt;script&gt;' data-note='\"&gt;&lt;img onerror=x&gt;'>mot</dfn>"))
                .isEqualTo("<dfn data-word=\"&quot;&gt;&lt;script&gt;\" data-note=\"&quot;&gt;&lt;img onerror=x&gt;\">mot</dfn>");
    }

    @Test
    @DisplayName("SEC-07 : une formule ne contient que des éléments de formule")
    void formulas() {
        assertThat(RichText.cleanFormula("<math display=\"block\"><mrow><mi mathvariant=\"normal\">x</mi><mo stretchy=\"false\">=</mo><mspace width=\"1em\"/></mrow></math>"))
                .isEqualTo("<math display=\"block\"><mrow><mi mathvariant=\"normal\">x</mi><mo stretchy=\"false\">=</mo><mspace width=\"1em\"></mspace></mrow></math>");
        Stream.of("<math href=\"javascript:alert(1)\"><mi xlink:href=\"javascript:alert(1)\" onclick=\"alert(1)\">a</mi></math>",
                "<math><annotation-xml encoding=\"text/html\"><img src=x onerror=alert(1)></annotation-xml><mi>a</mi></math>",
                "<math><mi>a<script>alert(1)</script></mi></math>", "<math><mi style=\"background:url(//mal.example)\">a</mi></math>",
                "<math><maction actiontype=\"statusline\"><mi>a</mi></maction></math>")
                .forEach(trap -> assertThat(RichText.cleanFormula(trap)).isEqualTo("<math><mi>a</mi></math>"));
        assertThat(RichText.cleanFormula("<math><mtext><table><mglyph><style><!--</style><img title=\"--&gt;&lt;img src=1 onerror=alert(1)&gt;\">"))
                .doesNotContain("img", "style", "table", "onerror");
        assertThat(RichText.cleanFormula("<strong>pas une formule</strong>")).isEmpty();
        assertThat(RichText.cleanFormula(null)).isEmpty();
    }

    @Test
    @DisplayName("SEC-07 : nettoyer deux fois ne change plus rien, même avec des balises mal fermées")
    void stable() {
        for (String html : List.of("<strong>un <em>deux</strong> trois</em>", "<mark>a<mark>b</mark></mark>", "&amp;lt;script&amp;gt;", "<math><mi>x", "a\nb\tc",
                "<dfn data-word=\"é = 1\" data-note=\"« à » & co\">x</dfn>", FRACTION + FRACTION, "<strong></strong>", "&lt;b&gt;")) {
            String once = RichText.clean(html);
            assertThat(RichText.clean(once)).isEqualTo(once);
        }
        assertThat(RichText.clean("&amp;lt;script&amp;gt;")).isEqualTo("&amp;lt;script&amp;gt;");
    }

    @Test
    @DisplayName("A-04 : un surlignage de plus de 45 signes et une définition de plus de 90 redeviennent du texte")
    void limits() {
        assertThat(RichText.clean("<mark>" + "a".repeat(45) + "</mark>")).contains("<mark>");
        assertThat(RichText.clean("<mark>" + "a".repeat(46) + "</mark>")).isEqualTo("a".repeat(46));
        assertThat(RichText.clean("<dfn data-word=\"a\" data-note=\"" + "b".repeat(90) + "\">a</dfn>")).contains("<dfn");
        assertThat(RichText.clean("<dfn data-word=\"a\" data-note=\"" + "b".repeat(91) + "\">a</dfn>")).isEqualTo("a");
    }

    private static ArticleContent article(Block... blocks) {
        return new ArticleContent("Titre", "Phrase", List.of(), null, List.of(blocks));
    }

    private static String words(int count) {
        return String.join(" ", IntStream.range(0, count).mapToObj(i -> "mot").toList());
    }

    @ParameterizedTest
    @DisplayName("B-04, R-07 : 200 mots par minute, arrondi au-dessus, une minute au moins")
    @org.junit.jupiter.params.provider.CsvSource({"0, 1", "1, 1", "200, 1", "201, 2", "1000, 5"})
    void readingTime(int count, int minutes) {
        assertThat(article(new Block.Paragraph(words(count))).minutes()).isEqualTo(minutes);
    }

    @Test
    @DisplayName("R-07 : les formules, les tableaux, le code et les légendes ne comptent pas")
    void readingTimeCountsTheText() {
        String many = words(300);
        assertThat(article(new Block.Code("Python", many), new Block.Table(List.of(List.of(many)), many), new Block.Formula("x", List.of(), -1, many),
                new Block.Pictures(List.of(), many), new Block.Chart(many, "", List.of(), List.of(), -1, many, many), new Block.Quote("mot", many)).minutes()).isEqualTo(1);
        String third = words(67);
        assertThat(article(new Block.Heading(third), new Block.Items(false, List.of(third)), new Block.Takeaways(List.of(third))).minutes()).isEqualTo(2);
        // Un signe seul n'est pas un mot, une mise en forme n'en ajoute pas.
        assertThat(article(new Block.Paragraph(words(199) + " <strong>mot</strong> : « ? » " + FRACTION)).minutes()).isEqualTo(1);
    }

    @Test
    @DisplayName("A-04 : « Ce qu'il faut retenir » est unique et ferme l'article, un graphique a trois courbes au plus")
    void shape() {
        ArticleContent content = article(new Block.Takeaways(List.of("un")), new Block.Paragraph("texte"), new Block.Takeaways(List.of("deux")));
        assertThat(content.blocks()).containsExactly(new Block.Paragraph("texte"), new Block.Takeaways(List.of("un", "deux")));
        var curve = new Block.Chart.Curve("a", List.of(1.0));
        assertThat(new Block.Chart("", "", List.of("1", "2"), List.of(curve, curve, curve, curve), 0, "", "").curves()).hasSize(3);
        var picture = new Block.Pictures.Picture(null, "", "");
        assertThat(new Block.Pictures(List.of(picture, picture), "").pictures()).hasSize(1);
        assertThat(new Block.Pictures(List.of(picture, picture, picture, picture), "").pictures()).hasSize(3);
    }
}

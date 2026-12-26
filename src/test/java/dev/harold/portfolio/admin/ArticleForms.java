package dev.harold.portfolio.admin;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Des articles inventés, comme l'éditeur les envoie. */
final class ArticleForms {

    static final String INLINE_FORMULA = "<math data-latex=\"x^2\"><msup><mi>x</mi><mn>2</mn></msup></math>";

    private ArticleForms() {
    }

    /** Ce qu'il faut pour aller en ligne, et rien de plus. */
    static Map<String, Object> minimal(String title, String cover, String... tags) {
        var article = new LinkedHashMap<String, Object>();
        article.put("title", title);
        article.put("phrase", "Une phrase sur « " + title + " ».");
        article.put("tags", List.of(tags));
        article.put("cover", cover);
        article.put("blocks", new ArrayList<>(List.of(block("PARAGRAPH", "html", "Un paragraphe."))));
        return article;
    }

    /** Un élément de chaque sorte. */
    static Map<String, Object> complete(String cover, String image, String... tags) {
        Map<String, Object> article = minimal("Comment un modèle apprend", cover, tags);
        article.put("blocks", new ArrayList<>(List.of(
                block("PARAGRAPH", "html", "La <dfn data-word=\"gradient\" data-note=\"la pente du terrain\">descente de gradient</dfn> cherche le <strong>bas</strong>, "
                        + "<mark>pas à pas</mark> : " + INLINE_FORMULA + ", puis <a href=\"https://example.com/\">recommence</a>."),
                block("HEADING", "text", "Mesurer l'erreur"),
                block("FORMULA", "latex", "a = b", "key", 2, "spoken", "a égale b", "terms", List.of(term("a", "le résultat", false), term("=", "", true), term("b", "la donnée", false))),
                block("SUBHEADING", "text", "Une remarque"),
                block("LIST", "numbered", false, "items", List.of("Un point", "Un <em>autre</em> point")),
                block("HEADING", "text", "Choisir le pas"),
                block("PICTURES", "caption", "Trois pas.", "pictures", List.of(picture(image, "Trop petit", "0,01"), picture(image, "Juste", "0,1"), picture(image, "Trop grand", "1"))),
                block("CHART", "title", "L'erreur baisse", "axis", "étape", "marks", List.of("0", "10", "20"), "key", 1, "caption", "Deux essais.", "spoken", "Les deux courbes descendent.",
                        "curves", List.of(Map.of("name", "lent", "values", List.of(3, 2.5, 2)), curveWithHole())),
                block("HEADING", "text", "Vérifier"),
                block("QUOTE", "html", "Un modèle simple est un bon début.", "author", "Une autrice inventée"),
                block("TABLE", "caption", "Les essais.", "rows", List.of(List.of("Pas", "Erreur"), List.of("0,1", "1 250,5"), List.of("1", "-3 %"))),
                block("CODE", "language", "Python", "text", "if a < b:\n    print(\"a & b\")\n"),
                block("PICTURES", "caption", "", "pictures", List.of(picture(image, "", ""))),
                block("TAKEAWAYS", "items", List.of("Le pas compte.", "L'erreur guide.")))));
        return article;
    }

    static Map<String, Object> block(String kind, Object... fields) {
        var block = new LinkedHashMap<String, Object>();
        block.put("kind", kind);
        for (int i = 0; i < fields.length; i += 2) {
            block.put((String) fields[i], fields[i + 1]);
        }
        return block;
    }

    static Map<String, Object> picture(String image, String name, String value) {
        var picture = new LinkedHashMap<String, Object>();
        picture.put("image", image);
        picture.put("name", name);
        picture.put("value", value);
        return picture;
    }

    private static Map<String, Object> term(String sign, String label, boolean operator) {
        String name = operator ? "mo" : "mi";
        return Map.of("mathml", "<math><" + name + ">" + sign + "</" + name + "></math>", "label", label, "operator", operator);
    }

    /** Une valeur manque au milieu. */
    private static Map<String, Object> curveWithHole() {
        var values = new ArrayList<Object>();
        values.add(3);
        values.add(null);
        values.add(-0.5);
        return Map.of("name", "juste", "values", values);
    }
}

package dev.harold.portfolio.publicsite;

import java.util.List;

/**
 * La page d'un article, prête à être écrite (B-01, U-08). Chaque texte est échappé par le gabarit : seules les formules, déjà nettoyées,
 * y entrent telles quelles (SEC-07).
 *
 * @param isoDate sa date pour les machines
 * @param summary les parties de l'article, ou rien s'il en a moins de trois
 */
public record ArticlePage(String title, String phrase, List<BlogPage.Filter> tags, String isoDate, String date, int minutes, Shot cover, List<Part> summary,
                          List<Block> blocks) {

    /** @param id son adresse dans la page */
    public record Part(String id, String title) {
    }

    /**
     * Un morceau de phrase.
     *
     * @param kind    « text », « strong », « em », « mark », « link », « word » ou « formula »
     * @param text    ses mots, ou le dessin nettoyé d'une formule
     * @param inside  ce qu'il contient
     * @param address celle d'un lien
     * @param before  un guillemet ou une parenthèse qui ne se sépare pas de lui
     * @param after   la ponctuation qui ne passe jamais seule à la ligne suivante
     */
    public record Piece(String kind, String text, List<Piece> inside, String address, String before, String after) {

        private static final int LONG_WORD = 28;

        public boolean isExternal() {
            return address.startsWith("https:");
        }

        /** Un groupe de mots trop long pour une ligne de téléphone peut se couper. */
        public boolean isLong() {
            return RichWords.length(inside) > LONG_WORD;
        }
    }

    /** Un élément de l'article. Son nom choisit la partie du gabarit qui le dessine. */
    public sealed interface Block {

        default String kind() {
            return getClass().getSimpleName().toLowerCase(java.util.Locale.ROOT);
        }
    }

    /** @param notes les mots expliqués dans ce paragraphe, dans l'ordre */
    public record Paragraph(List<Piece> pieces, List<Note> notes) implements Block {
    }

    public record Note(String word, String text) {
    }

    public record Heading(String id, String text) implements Block {
    }

    public record Subheading(String text) implements Block {
    }

    public record Points(boolean numbered, List<List<Piece>> items) implements Block {
    }

    public record Quote(List<Piece> pieces, String author) implements Block {
    }

    public record Picture(Shot shot, String caption) implements Block {

        private static final int WIDE = 960;

        /** Une grande image en largeur dépasse la colonne du texte. */
        public boolean isWide() {
            return shot.width() >= WIDE && shot.width() > shot.height() * 1.2;
        }
    }

    public record Comparison(List<Compared> pictures, String caption) implements Block {
    }

    public record Compared(Shot shot, String name, String value) {
    }

    public record Formula(List<Term> terms, String spoken) implements Block {
    }

    /** @param key le terme dont parle le texte, en bleu */
    public record Term(String mathml, String label, boolean key) {
    }

    /**
     * @param data   les valeurs, pour le script qui trace les courbes
     * @param header les titres du tableau qui les répète
     * @param rows   une ligne par repère : son nom, puis une valeur par courbe
     */
    public record Chart(String title, String data, List<String> header, List<List<String>> rows, String caption, String spoken) implements Block {
    }

    public record Table(List<Cell> header, List<List<Cell>> rows, String caption) implements Block {
    }

    /** @param number sa colonne ne contient que des nombres : elle s'aligne à droite */
    public record Cell(String text, boolean number) {
    }

    public record Code(String language, String text) implements Block {
    }

    public record Takeaways(String id, List<List<Piece>> items) implements Block {
    }

    /** Le titre rapetisse quand il est long (design system : 120, 96 puis 80). */
    public String titleSize() {
        int length = title.length();
        return length <= 24 ? "titre-article--court" : length <= 40 ? "" : length <= 75 ? "titre-article--long" : "titre-article--tres-long";
    }

    public boolean hasPictures() {
        return blocks.stream().anyMatch(block -> block instanceof Picture || block instanceof Comparison);
    }
}

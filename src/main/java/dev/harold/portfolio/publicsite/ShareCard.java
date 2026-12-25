package dev.harold.portfolio.publicsite;

import java.awt.Color;
import java.awt.Font;
import java.awt.FontFormatException;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.font.LineBreakMeasurer;
import java.awt.font.TextAttribute;
import java.awt.font.TextLayout;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.text.AttributedString;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Le dessin d'un lien partagé vers un projet, repris de la planche 14 de la charte : son image, ses catégories, puis son titre.
 * Aucune bibliothèque : Java dessine le texte avec les polices du site.
 */
final class ShareCard {

    /** La taille que demandent les réseaux sociaux. */
    static final int WIDTH = 1200;
    static final int HEIGHT = 630;
    static final int PICTURE_HEIGHT = 281;

    private static final Color BACKGROUND = new Color(0x101012);
    private static final Color QUIET = new Color(0xD5D5DA);
    private static final int MARGIN = 70;
    private static final int ROOM = WIDTH - 2 * MARGIN;
    /** Le milieu de la ligne des catégories. */
    private static final float KINDS_LINE = 341;
    private static final float KINDS_SIZE = 43;
    private static final String SIGNATURE = "Harold";
    private static final float SIGNATURE_SIZE = 67.6f;
    private static final float GAP = 40;
    private static final float TITLE_TOP = 385;
    private static final float TITLE_BOTTOM = 576;
    private static final float LINE_HEIGHT = 1.06f;
    private static final float TIGHT = -0.045f;
    private static final int MOST_LINES = 3;
    /** Un titre long est écrit plus petit. */
    private static final List<Float> TITLE_SIZES = List.of(86.5f, 74f, 60f, 50f, 42f);

    /** Lues au premier dessin, puis gardées. */
    private static final class Fonts {
        static final List<Font> TITLE = List.of(read("schibsted-grotesk-latin-600"), read("schibsted-grotesk-latin-ext-600"));
        static final List<Font> KINDS = List.of(read("schibsted-grotesk-latin-400"));
        static final List<Font> SIGNATURE = List.of(read("mynerve-ascii-400"));

        private static Font read(String name) {
            try (InputStream file = ShareCard.class.getResourceAsStream("/share/" + name + ".ttf")) {
                return Font.createFont(Font.TRUETYPE_FONT, file);
            } catch (IOException failure) {
                throw new UncheckedIOException(failure);
            } catch (FontFormatException broken) {
                throw new IllegalStateException(broken);
            }
        }
    }

    private ShareCard() {
    }

    /** @param picture l'image du projet ou le dessin de sa catégorie, déjà à la bonne taille */
    static BufferedImage draw(BufferedImage picture, String title, List<String> kinds) {
        var card = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D pen = card.createGraphics();
        try {
            pen.setRenderingHints(Map.of(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON,
                    RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON,
                    RenderingHints.KEY_FRACTIONALMETRICS, RenderingHints.VALUE_FRACTIONALMETRICS_ON));
            pen.setColor(BACKGROUND);
            pen.fillRect(0, 0, WIDTH, HEIGHT);
            pen.drawImage(picture, 0, 0, null);

            pen.setColor(Color.WHITE);
            TextLayout signature = line(pen, SIGNATURE, Fonts.SIGNATURE, SIGNATURE_SIZE);
            signature.draw(pen, WIDTH - MARGIN - signature.getAdvance(), KINDS_LINE + middle(signature));
            drawTitle(pen, title);
            pen.setColor(QUIET);
            drawKinds(pen, kinds, ROOM - signature.getAdvance() - GAP);
            return card;
        } finally {
            pen.dispose();
        }
    }

    /** Autant de catégories que la ligne peut en montrer, dans leur ordre. */
    private static void drawKinds(Graphics2D pen, List<String> kinds, float room) {
        for (int shown = kinds.size(); shown > 0; shown--) {
            TextLayout line = line(pen, String.join(", ", kinds.subList(0, shown)), Fonts.KINDS, KINDS_SIZE);
            if (line.getAdvance() <= room) {
                line.draw(pen, MARGIN, KINDS_LINE + middle(line));
                return;
            }
        }
    }

    private static void drawTitle(Graphics2D pen, String title) {
        if (title.isBlank()) {
            return;
        }
        float size = TITLE_SIZES.getLast();
        List<TextLayout> lines = List.of();
        for (float smaller : TITLE_SIZES) {
            size = smaller;
            lines = lines(pen, title, size);
            if (lines.size() <= MOST_LINES && lines.size() * size * LINE_HEIGHT <= TITLE_BOTTOM - TITLE_TOP) {
                break;
            }
        }
        if (lines.size() > MOST_LINES) {
            lines = lines(pen, shortened(pen, title, size), size);
        }
        float height = size * LINE_HEIGHT;
        for (int i = 0; i < lines.size(); i++) {
            float center = TITLE_BOTTOM - (lines.size() - i - 0.5f) * height;
            lines.get(i).draw(pen, MARGIN, center + middle(lines.get(i)));
        }
    }

    /** Coupe un titre interminable entre deux mots. */
    private static String shortened(Graphics2D pen, String title, float size) {
        String shorter = title;
        while (lines(pen, shorter + "…", size).size() > MOST_LINES) {
            int space = shorter.lastIndexOf(' ');
            shorter = shorter.substring(0, space > 0 ? space : shorter.length() - 1);
        }
        return shorter + "…";
    }

    private static List<TextLayout> lines(Graphics2D pen, String text, float size) {
        var measurer = new LineBreakMeasurer(write(text, Fonts.TITLE, size, TIGHT).getIterator(), pen.getFontRenderContext());
        var lines = new ArrayList<TextLayout>();
        while (measurer.getPosition() < text.length()) {
            lines.add(measurer.nextLayout(ROOM));
        }
        return lines;
    }

    private static TextLayout line(Graphics2D pen, String text, List<Font> fonts, float size) {
        return new TextLayout(write(text, fonts, size, 0).getIterator(), pen.getFontRenderContext());
    }

    /** Un signe absent des polices du site prend celle du serveur. @param spacing l'espace ajouté entre deux lettres, en part de leur taille */
    private static AttributedString write(String text, List<Font> fonts, float size, float spacing) {
        var written = new AttributedString(text);
        // Java ne lit l'espacement que dans la police elle-même.
        Map<TextAttribute, Object> look = Map.of(TextAttribute.SIZE, size, TextAttribute.TRACKING, spacing, TextAttribute.KERNING, TextAttribute.KERNING_ON);
        int length;
        for (int i = 0; i < text.length(); i += length) {
            int sign = text.codePointAt(i);
            length = Character.charCount(sign);
            Font font = fonts.stream().filter(known -> known.canDisplay(sign)).findFirst().orElseGet(() -> new Font(Font.SANS_SERIF, Font.BOLD, 1));
            written.addAttribute(TextAttribute.FONT, font.deriveFont(look), i, i + length);
        }
        return written;
    }

    /** La distance entre le milieu d'une ligne et le pied de ses lettres, comme dans un navigateur. */
    private static float middle(TextLayout line) {
        return (line.getAscent() - line.getDescent()) / 2;
    }
}

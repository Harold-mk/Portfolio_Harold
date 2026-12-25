package dev.harold.portfolio.publicsite;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ShareCardTests {

    private static final int MARGIN = 60;
    private static final BufferedImage TOP = new BufferedImage(ShareCard.WIDTH, ShareCard.PICTURE_HEIGHT, BufferedImage.TYPE_INT_RGB);

    /** Compte ce qui est dessiné dans une partie de l'image. */
    private static long marks(BufferedImage image, int fromX, int fromY, int toX, int toY) {
        int background = new Color(0x101012).getRGB();
        long marks = 0;
        for (int y = fromY; y < toY; y++) {
            for (int x = fromX; x < toX; x++) {
                if (image.getRGB(x, y) != background) {
                    marks++;
                }
            }
        }
        return marks;
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "Un titre", "Comment un modèle apprend de ses erreurs",
        "Un titre bien plus long que les autres, qui raconte presque tout le projet avant même d'avoir ouvert sa page",
        "Un titre interminable, un titre interminable, un titre interminable, un titre interminable, un titre interminable, un titre interminable, un titre interminable",
        "Anticonstitutionnellementanticonstitutionnellementanticonstitutionnellement", "Prévoir σ avec le théorème de Łukasiewicz → 日本"})
    @DisplayName("R-22 : un titre court ou long tient dans l'image, sans toucher ses bords")
    void titleFits(String title) {
        BufferedImage image = ShareCard.draw(TOP, title, List.of("Machine Learning", "Intelligence artificielle", "Développement", "Finance"));
        assertThat(List.of(image.getWidth(), image.getHeight())).isEqualTo(List.of(1200, 630));
        int below = ShareCard.PICTURE_HEIGHT + 1;
        assertThat(marks(image, 0, below, MARGIN, 630)).as("à gauche").isZero();
        assertThat(marks(image, 1200 - MARGIN, below, 1200, 630)).as("à droite").isZero();
        assertThat(marks(image, 0, 600, 1200, 630)).as("en bas").isZero();
        assertThat(marks(image, MARGIN, 385, 1200 - MARGIN, 600)).as("le titre").isPositive();
    }

    @Test
    @DisplayName("R-22 : une seule catégorie, aucune ou un titre vide se dessinent aussi")
    void littleContent() {
        assertThat(ShareCard.draw(TOP, "", List.of()).getWidth()).isEqualTo(1200);
        assertThat(ShareCard.draw(TOP, "Titre", List.of("Finance")).getHeight()).isEqualTo(630);
    }
}

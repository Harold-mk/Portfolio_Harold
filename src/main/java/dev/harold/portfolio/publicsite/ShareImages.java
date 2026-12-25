package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.media.Picture;
import dev.harold.portfolio.core.media.SharedImages;
import dev.harold.portfolio.core.project.Drawing;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import javax.imageio.ImageIO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * L'image qu'un réseau social montre sous le lien d'un projet (R-22). Son nom vient de ce qu'elle montre : un nouveau titre donne une
 * nouvelle image, et une image déjà faite n'est pas redessinée.
 */
@Component
class ShareImages {

    /**
     * Ce que montre l'image d'un projet.
     *
     * @param picture l'image du projet, ou rien
     * @param drawing le dessin de sa catégorie, qui la remplace
     */
    record Subject(String title, List<String> kinds, Picture picture, Drawing drawing) {
    }

    private static final Logger LOG = LoggerFactory.getLogger(ShareImages.class);
    /** À augmenter quand le dessin change : toutes les images sont alors refaites. */
    private static final int VERSION = 1;

    private final SharedImages images;

    ShareImages(SharedImages images) {
        this.images = images;
    }

    /** Dessine l'image si elle manque. Un échec n'empêche jamais une mise en ligne : le lien montre alors l'image du site. */
    Optional<String> draw(Subject subject) {
        String name = SharedImages.name(fingerprint(subject));
        try {
            if (!images.has(name)) {
                images.keep(ShareCard.draw(top(subject), subject.title(), subject.kinds()), name);
            }
            return Optional.of(name);
        } catch (IOException | RuntimeException failure) {
            LOG.error("L'image partagée de « {} » n'a pas pu être dessinée. Son lien montre l'image du site.", subject.title(), failure);
            return Optional.empty();
        }
    }

    void keepOnly(Set<String> shown) {
        try {
            images.keepOnly(shown);
        } catch (IOException | RuntimeException failure) {
            LOG.warn("D'anciennes images partagées n'ont pas pu être supprimées.", failure);
        }
    }

    private BufferedImage top(Subject subject) throws IOException {
        if (subject.picture() != null) {
            return images.fill(subject.picture(), ShareCard.WIDTH, ShareCard.PICTURE_HEIGHT);
        }
        try (InputStream drawing = ShareImages.class.getResourceAsStream("/share/" + subject.drawing().code() + ".png")) {
            return ImageIO.read(drawing);
        }
    }

    private static String fingerprint(Subject subject) {
        String shown = String.join("\n", String.valueOf(VERSION), subject.title(), String.join(", ", subject.kinds()),
                subject.picture() == null ? subject.drawing().code() : subject.picture().file());
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(shown.getBytes(StandardCharsets.UTF_8)), 0, 16);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}

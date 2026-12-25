package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.media.Picture;
import java.util.stream.Collectors;

/**
 * Une image posée dans une page. Le navigateur choisit la taille qui lui suffit.
 *
 * @param source      la version moyenne, pour un navigateur qui ne choisit pas
 * @param sources     toutes les versions, avec leur largeur
 * @param large       la plus grande, ouverte par un clic
 * @param description ce que montre l'image, pour ceux qui ne la voient pas
 */
public record Shot(String source, String sources, String large, int width, int height, Words description, Words caption) {

    private static final int USUAL = 1080;

    /** @param folder l'adresse des images : celle du site, ou celle de l'administration pour un aperçu */
    static Shot of(Picture picture, String folder, Words description, Words caption) {
        String sources = picture.widths().stream().map(width -> folder + picture.name(width) + " " + width + "w").collect(Collectors.joining(", "));
        return new Shot(folder + picture.nameFor(USUAL), sources, folder + picture.nameFor(picture.width()), picture.width(), picture.height(),
                description, caption);
    }

    /** Une capture de téléphone s'aligne en haut du cadre et dépasse par le bas. */
    public boolean isTall() {
        return width < height * 0.8;
    }
}

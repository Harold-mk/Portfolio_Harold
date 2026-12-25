package dev.harold.portfolio.core.media;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Un contenu qui montre des images. Une image utilisée ne se supprime pas (U-11). */
public interface ImageUsers {

    /** @return le nom des contenus qui montrent chaque image, en ligne ou en brouillon */
    Map<UUID, List<String>> imageUses();

    /** SEC-13 : les images de ses contenus en ligne, les seules que le site peut montrer. */
    Set<UUID> onlineImages();
}

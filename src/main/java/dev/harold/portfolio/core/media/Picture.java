package dev.harold.portfolio.core.media;

import java.util.List;
import java.util.stream.Stream;

/**
 * Une image rangée par le site, en plusieurs largeurs. Le navigateur prend la plus légère qui suffit.
 *
 * @param file   nom choisi par le site
 * @param width  largeur de la plus grande version
 * @param height hauteur de la plus grande version
 */
public record Picture(String file, int width, int height) {

    static final int LARGEST = 2400;
    /** Q-02 : la largeur demandée par un téléphone ordinaire, puis par un écran très fin, une tablette et un ordinateur. */
    private static final List<Integer> LIGHTER = List.of(480, 720, 1080, 1600);

    public List<Integer> widths() {
        return Stream.concat(LIGHTER.stream().filter(lighter -> lighter < width), Stream.of(width)).toList();
    }

    public String name(int width) {
        return file + "-" + width + ".webp";
    }

    /** La version la plus légère qui remplit cette largeur. */
    public String nameFor(int wanted) {
        return name(widths().stream().filter(available -> available >= wanted).findFirst().orElse(width));
    }

    List<String> names() {
        return widths().stream().map(this::name).toList();
    }
}

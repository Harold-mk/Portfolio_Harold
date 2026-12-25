package dev.harold.portfolio.core.media;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collection;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.stereotype.Component;

/**
 * Les largeurs des images suivent celles du site. Quand elles changent, les images déjà envoyées sont complétées au lancement suivant,
 * avant la première visite.
 */
@Component
@ConditionalOnWebApplication
class ImageWidths implements SmartInitializingSingleton {

    private static final Logger LOG = LoggerFactory.getLogger(ImageWidths.class);

    private final Images images;
    private final FileStore files;
    private final ImageTool tool;

    ImageWidths(Images images, FileStore files, ImageTool tool) {
        this.images = images;
        this.files = files;
        this.tool = tool;
    }

    @Override
    public void afterSingletonsInstantiated() {
        complete(images.all().stream().flatMap(image -> Stream.of(image.picture(), image.english()).filter(Objects::nonNull)).toList());
    }

    void complete(Collection<Picture> pictures) {
        for (Picture picture : pictures) {
            try {
                addMissing(picture);
            } catch (IOException | ImageTool.BrokenImageException | RuntimeException failure) {
                LOG.error("L'image {} n'a pas pu recevoir toutes ses largeurs.", picture.file(), failure);
            }
        }
        Map<String, Picture> known = pictures.stream().collect(Collectors.toMap(Picture::file, Function.identity()));
        try (Stream<String> names = files.names(".webp")) {
            names.filter(name -> {
                Picture picture = known.get(name.substring(0, name.lastIndexOf('-')));
                return picture != null && !picture.names().contains(name);
            }).forEach(files::delete);
        } catch (IOException | RuntimeException failure) {
            LOG.warn("D'anciennes largeurs d'images n'ont pas pu être supprimées.", failure);
        }
    }

    private void addMissing(Picture picture) throws IOException, ImageTool.BrokenImageException {
        Path largest = files.resolve(picture.name(picture.width()));
        if (!Files.exists(largest)) {
            return;
        }
        for (int width : picture.widths()) {
            if (!Files.exists(files.resolve(picture.name(width)))) {
                Path lighter = files.temporary();
                try {
                    tool.rewrite(largest, lighter, width, Images.ANY_HEIGHT);
                    files.keep(lighter, picture.name(width));
                } finally {
                    FileStore.deleteQuietly(lighter);
                }
            }
        }
    }
}

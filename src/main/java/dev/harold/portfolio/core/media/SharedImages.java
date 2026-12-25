package dev.harold.portfolio.core.media;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.stream.Stream;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import org.springframework.stereotype.Service;

/** Le rangement des images dessinées par le site pour ses liens partagés (R-22). Elles seules sont en JPEG. */
@Service
public class SharedImages {

    private static final String KIND = ".jpg";
    private static final float QUALITY = 0.9f;

    private final FileStore files;
    private final ImageTool tool;

    SharedImages(FileStore files, ImageTool tool) {
        this.files = files;
        this.tool = tool;
    }

    /** @param drawing 32 chiffres et lettres qui viennent de ce que montre l'image */
    public static String name(String drawing) {
        return drawing + KIND;
    }

    public boolean has(String name) {
        return Files.exists(files.resolve(name));
    }

    /** Une image du site, coupée autour de son centre pour remplir ce cadre. */
    public BufferedImage fill(Picture picture, int width, int height) throws IOException {
        Path cut = files.temporary();
        try {
            tool.cut(files.resolve(picture.nameFor(width)), cut, width, height);
            return ImageIO.read(cut.toFile());
        } catch (ImageTool.BrokenImageException broken) {
            throw new IOException(broken);
        } finally {
            FileStore.deleteQuietly(cut);
        }
    }

    public void keep(BufferedImage image, String name) throws IOException {
        Path file = files.temporary();
        try {
            write(image, file);
            files.keep(file, name);
        } finally {
            FileStore.deleteQuietly(file);
        }
    }

    /** Supprime les dessins qu'aucune page en ligne ne montre plus. */
    public void keepOnly(Set<String> shown) throws IOException {
        try (Stream<String> names = files.names(KIND)) {
            names.filter(name -> !shown.contains(name)).forEach(files::delete);
        }
    }

    private static void write(BufferedImage image, Path file) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        try (ImageOutputStream output = ImageIO.createImageOutputStream(file.toFile())) {
            ImageWriteParam settings = writer.getDefaultWriteParam();
            settings.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            settings.setCompressionQuality(QUALITY);
            writer.setOutput(output);
            writer.write(null, new IIOImage(image, null, null), settings);
        } finally {
            writer.dispose();
        }
    }
}

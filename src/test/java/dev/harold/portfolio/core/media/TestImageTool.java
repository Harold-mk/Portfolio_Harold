package dev.harold.portfolio.core.media;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.imageio.ImageIO;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Remplace libvips dans les tests des règles : il n'est installé que dans l'image Docker du site. Les tests du navigateur
 * envoient de vraies photos au vrai outil (media.spec.ts).
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestImageTool {

    @Bean
    @Primary
    Recorder recorder() {
        return new Recorder();
    }

    public static class Recorder implements ImageTool {

        /** Largeurs demandées depuis le début du test. */
        public final List<Integer> rewritten = new ArrayList<>();

        @Override
        public Size measure(Path source, ImageKind kind) throws BrokenImageException {
            try (var input = ImageIO.createImageInputStream(source.toFile())) {
                var reader = ImageIO.getImageReaders(input).next();
                reader.setInput(input);
                return new Size(reader.getWidth(0), reader.getHeight(0));
            } catch (IOException | RuntimeException unreadable) {
                throw new BrokenImageException(unreadable);
            }
        }

        /** Le vrai fichier n'est pas une image dans ces tests : il doit seulement exister. */
        @Override
        public void cut(Path source, Path target, int width, int height) throws BrokenImageException {
            try {
                if (!Files.exists(source)) {
                    throw new IOException("Fichier absent");
                }
                ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", target.toFile());
            } catch (IOException failure) {
                throw new BrokenImageException(failure);
            }
        }

        @Override
        public Size rewrite(Path source, Path target, int width, int height) throws BrokenImageException {
            rewritten.add(width);
            Size size = measure(source, null);
            double scale = Math.min(1, Math.min((double) width / size.width(), (double) height / size.height()));
            try {
                Files.write(target, "RIFF....WEBP, essai".getBytes(StandardCharsets.US_ASCII));
            } catch (IOException failure) {
                throw new BrokenImageException(failure);
            }
            return new Size((int) Math.round(size.width() * scale), (int) Math.round(size.height() * scale));
        }
    }
}

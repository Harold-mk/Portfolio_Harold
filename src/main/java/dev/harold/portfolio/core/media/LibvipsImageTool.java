package dev.harold.portfolio.core.media;

import app.photofox.vipsffm.VImage;
import app.photofox.vipsffm.Vips;
import app.photofox.vipsffm.VipsError;
import app.photofox.vipsffm.VipsOption;
import app.photofox.vipsffm.enums.VipsFailOn;
import app.photofox.vipsffm.enums.VipsInteresting;
import app.photofox.vipsffm.enums.VipsSize;
import java.lang.foreign.Arena;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import org.springframework.stereotype.Component;

/** libvips, fabriqué dans l'image Docker du site avec trois formats seulement. */
@Component
class LibvipsImageTool implements ImageTool {

    private static final int QUALITY = 84;
    private static final int NOTHING = 0;

    @Override
    public Size measure(Path source, ImageKind kind) throws BrokenImageException {
        return run(arena -> sizeOf(switch (kind) {
            case JPEG -> VImage.jpegload(arena, source.toString());
            case PNG -> VImage.pngload(arena, source.toString());
            case WEBP -> VImage.webpload(arena, source.toString());
        }));
    }

    @Override
    public Size rewrite(Path source, Path target, int width, int height) throws BrokenImageException {
        return run(arena -> {
            // La photo est remise droite, puis ses couleurs passent dans celles du Web avant que son profil soit retiré.
            VImage image = VImage.thumbnail(arena, source.toString(), width,
                    VipsOption.Int("height", height),
                    VipsOption.Enum("size", VipsSize.SIZE_DOWN),
                    VipsOption.String("output-profile", "srgb"),
                    VipsOption.Enum("fail-on", VipsFailOn.FAIL_ON_TRUNCATED));
            image.webpsave(target.toString(),
                    VipsOption.Int("Q", QUALITY),
                    VipsOption.Boolean("smart-subsample", true),
                    VipsOption.Int("keep", NOTHING));
            return sizeOf(image);
        });
    }

    @Override
    public void cut(Path source, Path target, int width, int height) throws BrokenImageException {
        run(arena -> {
            VImage image = VImage.thumbnail(arena, source.toString(), width,
                    VipsOption.Int("height", height),
                    VipsOption.Enum("crop", VipsInteresting.INTERESTING_CENTRE));
            // Une image transparente se pose sur du blanc, comme sur le site.
            VImage opaque = image.hasAlpha() ? image.flatten(VipsOption.ArrayDouble("background", List.of(255.0, 255.0, 255.0))) : image;
            opaque.pngsave(target.toString(), VipsOption.Int("compression", 1), VipsOption.Int("keep", NOTHING));
            return sizeOf(opaque);
        });
    }

    private static Size sizeOf(VImage image) {
        return new Size(image.getWidth(), image.getHeight());
    }

    /** Une image à la fois : deux grandes photos ensemble doubleraient la mémoire utilisée. */
    private synchronized Size run(Function<Arena, Size> work) throws BrokenImageException {
        var result = new AtomicReference<Size>();
        try {
            Vips.run(arena -> result.set(work.apply(arena)));
        } catch (VipsError unreadable) {
            throw new BrokenImageException(unreadable);
        }
        return result.get();
    }
}

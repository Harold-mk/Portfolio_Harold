package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.media.Images;
import java.time.Duration;
import java.util.Optional;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.server.ResponseStatusException;

/** Les images des contenus en ligne. Celle d'un brouillon ou d'un contenu retiré est introuvable (SEC-13). */
@Controller
@ConditionalOnWebApplication
class PublicImageController {

    static final String FOLDER = "/images/";

    private final PreparedPages pages;
    private final Images images;

    PublicImageController(PreparedPages pages, Images images) {
        this.pages = pages;
        this.images = images;
    }

    @GetMapping(FOLDER + "{name}")
    ResponseEntity<Resource> image(@PathVariable String name) {
        // Le nom change avec le contenu : une image déjà reçue ne se redemande pas.
        return Optional.of(name).filter(pages::shows).flatMap(images::stored).map(file -> ResponseEntity.ok()
                .contentType(name.endsWith(".jpg") ? MediaType.IMAGE_JPEG : MediaType.parseMediaType("image/webp"))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
                .<Resource>body(new FileSystemResource(file))).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }
}

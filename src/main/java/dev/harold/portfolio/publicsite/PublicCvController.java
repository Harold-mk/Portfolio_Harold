package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.media.CurriculumVitae.Document;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.server.ResponseStatusException;

/** Le CV, toujours à la même adresse (P-11, U-06). */
@Controller
@ConditionalOnWebApplication
class PublicCvController {

    static final String PATH = "/cv";

    private final PreparedPages pages;

    PublicCvController(PreparedPages pages) {
        this.pages = pages;
    }

    @GetMapping(PATH)
    ResponseEntity<Resource> cv() {
        Document cv = pages.cv().filter(document -> Files.exists(document.file())).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(cv.name(), StandardCharsets.UTF_8).build().toString())
                // Seul ce fichier porte le numéro de téléphone : Google ne le montre pas dans ses résultats.
                .header("X-Robots-Tag", "noindex")
                .cacheControl(CacheControl.noCache())
                // Chaque CV reçu a un nouveau nom de fichier : le même nom veut dire le même contenu.
                .eTag(cv.file().getFileName().toString())
                .body(new FileSystemResource(cv.file()));
    }
}

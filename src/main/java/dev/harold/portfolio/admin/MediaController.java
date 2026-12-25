package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.media.CurriculumVitae;
import dev.harold.portfolio.core.media.Image;
import dev.harold.portfolio.core.media.Images;
import dev.harold.portfolio.core.media.Picture;
import dev.harold.portfolio.core.media.RefusedFileException;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Médias et CV. Un envoi contient le fichier seul, et son nom dans l'adresse. Il faut une session et son jeton (SEC-14). */
@RestController
@RequestMapping("/api")
class MediaController {

    static final String IMAGE_FILES = "/api/images/files/";
    private static final int GRID = 480;
    private static final int DIALOG = 1080;

    /** Les adresses de deux versions : une pour la grille, une plus grande pour la boîte. */
    record PictureView(String small, String large, int width, int height) {

        static PictureView of(Picture picture) {
            return picture == null ? null : new PictureView(IMAGE_FILES + picture.nameFor(GRID), IMAGE_FILES + picture.nameFor(DIALOG),
                    picture.width(), picture.height());
        }
    }

    record ImageView(UUID id, String name, long weight, PictureView picture, PictureView english, String french, String inEnglish, List<String> uses) {
    }

    record DescriptionForm(String french, String english) {
    }

    record CvView(String name, long weight, Instant addedAt) {

        static CvView of(CurriculumVitae.Document document) {
            return new CvView(document.name(), document.weight(), document.addedAt());
        }
    }

    private final Images images;
    private final CurriculumVitae cv;

    MediaController(Images images, CurriculumVitae cv) {
        this.images = images;
        this.cv = cv;
    }

    @GetMapping("/images")
    List<ImageView> images() {
        return images.all().stream().map(this::view).toList();
    }

    @PostMapping("/images")
    ImageView add(@RequestParam String name, HttpServletRequest request) throws IOException, RefusedFileException {
        return view(images.add(name, request.getInputStream()));
    }

    @PostMapping("/images/{id}/file")
    ImageView replace(@PathVariable UUID id, @RequestParam String name, HttpServletRequest request) throws IOException, RefusedFileException {
        return view(images.replace(id, name, request.getInputStream(), RequestVisitor.of(request).deviceName()));
    }

    @PostMapping("/images/{id}/english")
    ImageView setEnglish(@PathVariable UUID id, HttpServletRequest request) throws IOException, RefusedFileException {
        return view(images.setEnglish(id, request.getInputStream(), RequestVisitor.of(request).deviceName()));
    }

    @PostMapping("/images/{id}/english/remove")
    ImageView removeEnglish(@PathVariable UUID id, HttpServletRequest request) {
        return view(images.removeEnglish(id, RequestVisitor.of(request).deviceName()));
    }

    @PostMapping("/images/{id}/description")
    ImageView describe(@PathVariable UUID id, @RequestBody DescriptionForm form) {
        return view(images.describe(id, Texts.of(form.french()), Texts.of(form.english())));
    }

    @PostMapping("/images/{id}/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id, HttpServletRequest request) {
        List<String> uses = images.delete(id, RequestVisitor.of(request).deviceName());
        if (!uses.isEmpty()) {
            throw new ProblemException(Problem.used(uses));
        }
    }

    @GetMapping("/images/files/{name}")
    ResponseEntity<Resource> file(@PathVariable String name) {
        // Le nom change avec le contenu : le navigateur peut garder l'image. Elle reste privée, pour lui seul.
        return images.file(name).map(file -> ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("image/webp"))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePrivate())
                .body(resource(file))).orElseThrow();
    }

    @GetMapping("/cv")
    ResponseEntity<CvView> cv() {
        return cv.current().map(document -> ResponseEntity.ok(CvView.of(document))).orElse(ResponseEntity.noContent().build());
    }

    @PostMapping("/cv")
    CvView replaceCv(@RequestParam String name, HttpServletRequest request) throws IOException, RefusedFileException {
        return CvView.of(cv.replace(name, request.getInputStream(), RequestVisitor.of(request).deviceName()));
    }

    @GetMapping("/cv/file")
    ResponseEntity<Resource> cvFile() {
        return cv.current().filter(document -> Files.exists(document.file())).map(document -> ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"cv.pdf\"")
                .cacheControl(CacheControl.noStore())
                .body(resource(document.file()))).orElseThrow();
    }

    private static Resource resource(Path file) {
        return new FileSystemResource(file);
    }

    private ImageView view(Image image) {
        return new ImageView(image.id(), image.name(), image.weight(), PictureView.of(image.picture()), PictureView.of(image.english()),
                image.french(), image.inEnglish(), images.usesOf(image.id()));
    }
}

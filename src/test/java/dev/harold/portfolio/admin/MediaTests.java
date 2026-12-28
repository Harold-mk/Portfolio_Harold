package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.admin.Browser.Answer;
import dev.harold.portfolio.core.media.TestFiles;
import dev.harold.portfolio.core.media.TestImageTool;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionJavaScript;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;

class MediaTests extends AdminTest {

    private static final Path FOLDER = Path.of(System.getProperty("test.files", "target/test-files"));
    private static final int TEN_MEGABYTES = 10 * 1024 * 1024;

    @Autowired
    private TestImageTool.Recorder tool;

    private Browser harold;

    @BeforeEach
    void open() throws IOException {
        for (Path file : files()) {
            Files.delete(file);
        }
        tool.rewritten.clear();
        createAccount();
        harold = signIn(firefox());
        database.sql("delete from journal").update();
    }

    private static List<Path> files() throws IOException {
        try (var files = Files.list(FOLDER)) {
            return files.toList();
        }
    }

    private String add(String name, byte[] content) {
        Answer answer = harold.upload("/api/images", name, content);
        assertThat(answer.status()).as(answer.body()).isEqualTo(200);
        return answer.json().path("id").asString();
    }

    private void refuses(Answer answer, String problem) throws IOException {
        assertThat(answer.status()).isEqualTo(422);
        assertThat(answer.problem()).isEqualTo(problem);
        assertThat(harold.get("/api/images").json()).isEmpty();
        assertThat(files()).isEmpty();
    }

    @ParameterizedTest
    @DisplayName("A-05 : une image JPG ou PNG est rangée en plusieurs tailles, jamais agrandie")
    @CsvSource({"jpg, 3000, 1500, 2400, 1200, 5", "png, 1200, 800, 1200, 800, 4", "png, 300, 200, 300, 200, 1"})
    void imagesAreKept(String format, int width, int height, int keptWidth, int keptHeight, int versions) throws IOException {
        add("photo." + format, TestFiles.image(format, width, height));
        var image = harold.get("/api/images").json().get(0);
        assertThat(image.path("name").asString()).isEqualTo("photo." + format);
        assertThat(image.path("picture").path("width").asInt()).isEqualTo(keptWidth);
        assertThat(image.path("picture").path("height").asInt()).isEqualTo(keptHeight);
        assertThat(image.path("uses")).isEmpty();
        assertThat(files()).hasSize(versions);
        Answer file = harold.get(image.path("picture").path("small").asString());
        assertThat(file.status()).isEqualTo(200);
        assertThat(file.header("Content-Type")).isEqualTo("image/webp");
        // SEC-33 : rien ne reste dans le navigateur après la déconnexion, même une image qui n'est pas en ligne.
        assertThat(file.header("Cache-Control")).isEqualTo("no-store");
    }

    @Test
    @DisplayName("SEC-14 : un programme renommé en .jpg est refusé, et rien n'est gardé")
    void renamedProgramIsRefused() throws IOException {
        for (byte[] content : List.of("MZ\u0090 programme".getBytes(StandardCharsets.ISO_8859_1), "#!/bin/sh\necho".getBytes(StandardCharsets.US_ASCII),
                "<svg xmlns='http://www.w3.org/2000/svg'/>".getBytes(StandardCharsets.US_ASCII), "GIF89a".getBytes(StandardCharsets.US_ASCII),
                TestFiles.plainPdf(), new byte[0])) {
            refuses(harold.upload("/api/images", "vacances.jpg", content), "NOT_AN_IMAGE");
        }
        // Le début est celui d'une image, pas la suite.
        refuses(harold.upload("/api/images", "vacances.jpg", new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 'M', 'Z'}), "BROKEN_IMAGE");
        assertThat(tool.rewritten).isEmpty();
    }

    @Test
    @DisplayName("SEC-14, SEC-33 : un bon contenu est refusé quand le nom annonce un autre format")
    void wrongNamesAreRefused() throws IOException {
        byte[] image = TestFiles.image("png", 50, 50);
        for (String name : new String[] {"photo.exe", "photo.png.html", "photo", "png", "photo.pdf"}) {
            refuses(harold.upload("/api/images", name, image), "NOT_AN_IMAGE");
        }
        refuses(harold.upload("/api/cv", "cv.html", TestFiles.plainPdf()), "NOT_A_PDF");
        assertThat(files()).isEmpty();
        // Une photo enregistrée sous une mauvaise terminaison d'image reste acceptée : le site la réécrit de toute façon.
        add("photo.JPG", image);
        assertThat(harold.upload("/api/cv", "Mon CV.PDF", TestFiles.plainPdf()).status()).isEqualTo(200);
    }

    @Test
    @DisplayName("SEC-14 : sans session, aucun fichier n'est reçu")
    void strangerSendsNothing() throws IOException {
        Browser stranger = chrome();
        stranger.session();
        assertThat(stranger.upload("/api/images", "photo.png", TestFiles.image("png", 10, 10)).status()).isEqualTo(401);
        assertThat(stranger.upload("/api/cv", "cv.pdf", TestFiles.plainPdf()).status()).isEqualTo(401);
        assertThat(files()).isEmpty();
    }

    @Test
    @DisplayName("A-05 : une image de 10 Mo passe, un octet de plus est refusé")
    void heavyImagesAreRefused() throws IOException {
        byte[] image = TestFiles.image("png", 50, 50);
        Answer refusal = harold.upload("/api/images", "lourde.png", Arrays.copyOf(image, TEN_MEGABYTES + 1));
        refuses(refusal, "TOO_HEAVY");
        assertThat(refusal.json().path("count").asInt()).isEqualTo(TEN_MEGABYTES + 1);
        add("juste.png", Arrays.copyOf(image, TEN_MEGABYTES));
    }

    @Test
    @DisplayName("SEC-15 : une image de plus de 40 millions de pixels est refusée sans être ouverte")
    void hugeImagesAreRefused() throws IOException {
        Answer refusal = harold.upload("/api/images", "geante.png", TestFiles.hugePng(8001, 5000));
        refuses(refusal, "TOO_MANY_PIXELS");
        assertThat(refusal.json().path("count").asInt()).isEqualTo(40_005_000);
        assertThat(tool.rewritten).isEmpty();
        add("limite.png", TestFiles.hugePng(8000, 5000));
    }

    @ParameterizedTest
    @DisplayName("SEC-17, SEC-07 : le site choisit le nom du fichier, celui reçu n'est qu'un texte")
    @ValueSource(strings = {"../../../etc/passwd.png", "C:\\Windows\\outil.exe.png", "<script>alert(1)</script>.png", "'; drop table image; --.png", "\u202eexe.png"})
    void siteChoosesTheName(String name) throws IOException {
        add(name, TestFiles.image("png", 600, 400));
        assertThat(files()).hasSize(2).allMatch(file -> file.getFileName().toString().matches("[0-9a-f]{32}-(480|600)\\.webp"));
        String shown = harold.get("/api/images").json().get(0).path("name").asString();
        assertThat(shown).doesNotContain("/", "\\", "\u202e").isNotEmpty();
    }

    @Test
    @DisplayName("SEC-13, SEC-17 : un nom inventé, un autre dossier ou une taille absente répondent « page introuvable »")
    void onlyKnownFilesAreServed() {
        add("photo.png", TestFiles.image("png", 600, 400));
        String file = harold.get("/api/images").json().get(0).path("picture").path("small").asString();
        for (String path : List.of(file.replace("-480", "-481"), file.replace("-480", ""), "/api/images/files/..%2Fsecret", "/api/images/files/a-480.webp",
                "/api/images/files/%2e%2e%2faccess.key")) {
            assertThat(harold.get(path).status()).as(path).isIn(400, 404);
            String seenByAll = path.replace("/api/images/files/", "/images/");
            assertThat(visitor().get(seenByAll).status()).as(seenByAll).isIn(400, 404);
        }
        assertThat(firefox().get(file).status()).isEqualTo(401);
        assertThat(visitor().get(file).status()).isEqualTo(404);
    }

    @Test
    @DisplayName("SEC-13 : un fichier disparu du dossier répond « page introuvable », sans détail technique")
    void lostFilesAreNotAFailure() throws IOException {
        add("photo.png", TestFiles.image("png", 300, 200));
        harold.upload("/api/cv", "cv.pdf", TestFiles.plainPdf());
        String file = harold.get("/api/images").json().get(0).path("picture").path("small").asString();
        for (Path lost : files()) {
            Files.delete(lost);
        }
        assertThat(harold.get(file).status()).isEqualTo(404);
        assertThat(harold.get("/api/cv/file").status()).isEqualTo(404);
    }

    @Test
    @DisplayName("U-11 : la description s'écrit dans les deux langues, et reste quand l'image est remplacée")
    void descriptionStays() throws IOException {
        String id = add("avant.png", TestFiles.image("png", 600, 400));
        Answer described = harold.post("/api/images/" + id + "/description", "french", " Une <b>courbe</b> ", "english", "A curve");
        assertThat(described.json().path("french").asString()).isEqualTo("Une <b>courbe</b>");
        List<Path> before = files();

        Answer replaced = harold.upload("/api/images/" + id + "/file", "apres.jpg", TestFiles.image("jpg", 900, 300));
        assertThat(replaced.json().path("name").asString()).isEqualTo("apres.jpg");
        assertThat(replaced.json().path("inEnglish").asString()).isEqualTo("A curve");
        assertThat(replaced.json().path("picture").path("width").asInt()).isEqualTo(900);
        // Un nouveau nom : aucun navigateur ne peut montrer l'ancienne image.
        assertThat(files()).hasSize(3).doesNotContainAnyElementsOf(before);
        assertThat(journal()).containsExactly("IMAGE_REPLACED");
        assertThat(database.sql("select subject from journal").query(String.class).single()).isEqualTo("apres.jpg");
    }

    @Test
    @DisplayName("U-11 : un remplacement refusé garde l'image en place")
    void refusedReplacementChangesNothing() throws IOException {
        String id = add("photo.png", TestFiles.image("png", 600, 400));
        List<Path> before = files();
        assertThat(harold.upload("/api/images/" + id + "/file", "faux.png", new byte[] {1, 2, 3}).problem()).isEqualTo("NOT_AN_IMAGE");
        assertThat(files()).containsExactlyInAnyOrderElementsOf(before);
        assertThat(harold.get("/api/images").json().get(0).path("name").asString()).isEqualTo("photo.png");
    }

    @Test
    @DisplayName("U-11 : une version anglaise s'ajoute et se retire")
    void englishVersion() throws IOException {
        String id = add("schema.png", TestFiles.image("png", 400, 300));
        assertThat(harold.upload("/api/images/" + id + "/english", "diagram.png", TestFiles.image("png", 410, 300)).json()
                .path("english").path("width").asInt()).isEqualTo(410);
        assertThat(files()).hasSize(2);
        assertThat(harold.post("/api/images/" + id + "/english/remove").json().path("english").isNull()).isTrue();
        assertThat(files()).hasSize(1);
    }

    @Test
    @DisplayName("V-07, SEC-29 : une image supprimée disparaît du dossier, et laisse une ligne au journal")
    void deletedImageIsGone() throws IOException {
        String id = add("photo.png", TestFiles.image("png", 600, 400));
        assertThat(harold.post("/api/images/" + id + "/delete").status()).isEqualTo(204);
        assertThat(files()).isEmpty();
        assertThat(harold.get("/api/images").json()).isEmpty();
        assertThat(journal()).containsExactly("IMAGE_DELETED");
        assertThat(harold.post("/api/images/" + id + "/delete").status()).isEqualTo(404);
    }

    @Test
    @DisplayName("A-05, SEC-29 : le nouveau CV remplace l'ancien, et laisse une ligne au journal")
    void newCvReplacesTheOld() throws IOException {
        assertThat(harold.get("/api/cv").status()).isEqualTo(204);
        assertThat(harold.get("/api/cv/file").status()).isEqualTo(404);
        assertThat(harold.upload("/api/cv", "cv-2026.pdf", TestFiles.plainPdf()).json().path("name").asString()).isEqualTo("cv-2026.pdf");
        assertThat(harold.upload("/api/cv", "cv-2027.pdf", TestFiles.plainPdf()).status()).isEqualTo(200);
        assertThat(harold.get("/api/cv").json().path("name").asString()).isEqualTo("cv-2027.pdf");
        assertThat(files()).hasSize(1);
        assertThat(journal()).containsExactly("CV_CHANGED", "CV_CHANGED");
        Answer file = harold.get("/api/cv/file");
        assertThat(file.header("Content-Type")).isEqualTo("application/pdf");
        assertThat(file.body()).startsWith("%PDF-");
    }

    @Test
    @DisplayName("SEC-16 : un CV piégé est refusé, et l'ancien reste")
    void trappedCvIsRefused() throws IOException {
        harold.upload("/api/cv", "cv.pdf", TestFiles.plainPdf());
        byte[] trapped = TestFiles.pdf(document -> document.getDocumentCatalog().setOpenAction(new PDActionJavaScript("app.alert(1)")));
        assertThat(harold.upload("/api/cv", "piege.pdf", trapped).problem()).isEqualTo("PDF_WITH_SCRIPT");
        assertThat(harold.upload("/api/cv", "photo.pdf", TestFiles.image("png", 10, 10)).problem()).isEqualTo("NOT_A_PDF");
        assertThat(harold.get("/api/cv").json().path("name").asString()).isEqualTo("cv.pdf");
        assertThat(files()).hasSize(1);
    }
}

package dev.harold.portfolio.core.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.junit.jupiter.api.Named.named;
import static org.junit.jupiter.params.provider.Arguments.arguments;

import dev.harold.portfolio.core.media.RefusedFileException.Reason;
import dev.harold.portfolio.core.media.TestFiles.PdfChange;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSString;
import org.apache.pdfbox.pdmodel.PDDocumentNameDictionary;
import org.apache.pdfbox.pdmodel.PDEmbeddedFilesNameTreeNode;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.common.filespecification.PDComplexFileSpecification;
import org.apache.pdfbox.pdmodel.common.filespecification.PDEmbeddedFile;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionJavaScript;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionLaunch;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationFileAttachment;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class PdfInspectorTests {

    @TempDir
    Path folder;

    private final PdfInspector inspector = new PdfInspector();

    private Path write(byte[] content) throws IOException {
        return Files.write(folder.resolve("essai.pdf"), content);
    }

    private static PdfChange link(String address) {
        return document -> {
            var action = new PDActionURI();
            action.setURI(address);
            var link = new PDAnnotationLink();
            link.setRectangle(new PDRectangle(10, 10, 100, 20));
            link.setAction(action);
            document.getPage(0).setAnnotations(List.of(link));
        };
    }

    private static COSDictionary script() {
        return new PDActionJavaScript("app.alert(1)").getCOSObject();
    }

    static Stream<Arguments> traps() {
        PdfChange onOpening = document -> document.getDocumentCatalog().setOpenAction(new PDActionJavaScript("app.alert(1)"));
        PdfChange onAPage = document -> {
            var actions = new COSDictionary();
            actions.setItem(COSName.O, script());
            document.getPage(0).getCOSObject().setItem(COSName.AA, actions);
        };
        // Aucune page ne mène à cet objet : il est seulement rangé dans le fichier.
        PdfChange hiddenAway = document -> document.getDocumentInformation().getCOSObject().setItem(COSName.getPDFName("Divers"), script());
        PdfChange namedScript = document -> {
            var names = new COSDictionary();
            names.setItem(COSName.getPDFName("JavaScript"), new COSDictionary());
            document.getDocumentCatalog().getCOSObject().setItem(COSName.NAMES, names);
        };
        PdfChange program = document -> {
            var launch = new PDActionLaunch();
            launch.getCOSObject().setItem(COSName.F, new COSString("calc.exe"));
            document.getDocumentCatalog().setOpenAction(launch);
        };
        PdfChange sending = document -> {
            var action = new COSDictionary();
            action.setItem(COSName.TYPE, COSName.getPDFName("Action"));
            action.setItem(COSName.S, COSName.getPDFName("SubmitForm"));
            document.getDocumentCatalog().getCOSObject().setItem(COSName.OPEN_ACTION, action);
        };
        PdfChange hiddenFile = document -> {
            var file = new PDEmbeddedFile(document, new ByteArrayInputStream("MZ".getBytes(StandardCharsets.US_ASCII)));
            var specification = new PDComplexFileSpecification();
            specification.setFile("outil.exe");
            specification.setEmbeddedFile(file);
            var tree = new PDEmbeddedFilesNameTreeNode();
            tree.setNames(Map.of("outil.exe", specification));
            var names = new PDDocumentNameDictionary(document.getDocumentCatalog());
            names.setEmbeddedFiles(tree);
            document.getDocumentCatalog().setNames(names);
        };
        PdfChange attached = document -> {
            var attachment = new PDAnnotationFileAttachment();
            attachment.setRectangle(new PDRectangle(10, 10, 20, 20));
            document.getPage(0).setAnnotations(List.of(attachment));
        };
        PdfChange locked = document -> document.protect(new StandardProtectionPolicy("a", "b", new AccessPermission()));
        PdfChange halfLocked = document -> document.protect(new StandardProtectionPolicy("a", "", new AccessPermission()));
        return Stream.of(
                arguments(named("un script à l'ouverture", onOpening), Reason.PDF_WITH_SCRIPT),
                arguments(named("un script sur une page", onAPage), Reason.PDF_WITH_SCRIPT),
                arguments(named("un script dans un objet inutilisé", hiddenAway), Reason.PDF_WITH_SCRIPT),
                arguments(named("une liste de scripts", namedScript), Reason.PDF_WITH_SCRIPT),
                arguments(named("un programme à lancer", program), Reason.PDF_WITH_SCRIPT),
                arguments(named("un envoi vers un autre site", sending), Reason.PDF_WITH_SCRIPT),
                arguments(named("un lien qui cache un script", link("javascript:alert(1)")), Reason.PDF_WITH_SCRIPT),
                arguments(named("un fichier caché", hiddenFile), Reason.PDF_WITH_FILE),
                arguments(named("une pièce jointe sur une page", attached), Reason.PDF_WITH_FILE),
                arguments(named("un mot de passe", locked), Reason.LOCKED_PDF),
                arguments(named("une protection qui s'ouvre sans mot de passe", halfLocked), Reason.LOCKED_PDF));
    }

    @ParameterizedTest(name = "SEC-16 : {0} est refusé")
    @MethodSource("traps")
    void trapsAreRefused(PdfChange trap, Reason expected) throws IOException {
        Path file = write(TestFiles.pdf(trap));
        var refusal = catchThrowableOfType(RefusedFileException.class, () -> inspector.inspect(file));
        assertThat(refusal).isNotNull();
        assertThat(refusal.reason()).isEqualTo(expected);
    }

    @Test
    @DisplayName("SEC-16 : un script dont le nom est déguisé est refusé")
    void disguisedNameIsRefused() throws IOException {
        String text = new String(TestFiles.pdf(document -> document.getDocumentInformation().getCOSObject()
                .setItem(COSName.getPDFName("Divers"), script())), StandardCharsets.ISO_8859_1);
        // Un lecteur de PDF comprend « #61 » comme un « a ». La longueur change, mais PDFBox retrouve les objets.
        Path file = write(text.replace("/JavaScript", "/J#61vaScript").getBytes(StandardCharsets.ISO_8859_1));
        var refusal = catchThrowableOfType(RefusedFileException.class, () -> inspector.inspect(file));
        assertThat(refusal).isNotNull();
    }

    @Test
    @DisplayName("SEC-16 : un CV avec des liens est accepté")
    void cvIsAccepted() throws IOException {
        Path plain = write(TestFiles.plainPdf());
        assertThatCode(() -> inspector.inspect(plain)).doesNotThrowAnyException();
        for (String address : List.of("https://example.com/cv", "mailto:harold@example.com", "tel:+33100000000")) {
            Path file = write(TestFiles.pdf(link(address)));
            assertThatCode(() -> inspector.inspect(file)).as(address).doesNotThrowAnyException();
        }
    }

    @Test
    @DisplayName("SEC-14 : un fichier qui n'est pas un PDF est refusé, même s'il commence comme un PDF")
    void otherFilesAreRefused() throws IOException {
        for (byte[] content : List.of(new byte[0], "MZ\u0000programme".getBytes(StandardCharsets.US_ASCII),
                "%PDF-1.7\nrien d'autre".getBytes(StandardCharsets.US_ASCII), TestFiles.image("png", 20, 20))) {
            Path file = write(content);
            var refusal = catchThrowableOfType(RefusedFileException.class, () -> inspector.inspect(file));
            assertThat(refusal).isNotNull();
            assertThat(refusal.reason()).isEqualTo(Reason.NOT_A_PDF);
        }
    }
}

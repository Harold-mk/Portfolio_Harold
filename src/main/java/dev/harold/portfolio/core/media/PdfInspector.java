package dev.harold.portfolio.core.media;

import dev.harold.portfolio.core.media.RefusedFileException.Reason;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Collections;
import java.util.Deque;
import java.util.IdentityHashMap;
import java.util.Locale;
import java.util.Set;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSDocument;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSObject;
import org.apache.pdfbox.cos.COSObjectKey;
import org.apache.pdfbox.cos.COSStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.springframework.stereotype.Component;

/**
 * SEC-16 : refuse un PDF qui contient un script ou un fichier caché. Tous ses objets sont examinés, même ceux qu'aucune page
 * n'utilise.
 */
@Component
class PdfInspector {

    private static final byte[] START = "%PDF-".getBytes(StandardCharsets.US_ASCII);

    /** Ces entrées portent un script, ou une action qui part toute seule. */
    private static final Set<String> SCRIPT_KEYS = Set.of("JS", "JavaScript", "XFA");
    private static final COSName AUTOMATIC_ACTIONS = COSName.getPDFName("AA");
    private static final Set<String> FILE_KEYS = Set.of("EmbeddedFiles", "RichMediaContent");
    private static final COSName ATTACHED_FILE = COSName.getPDFName("EF");

    /** Seules actions admises : aller à une page, ouvrir un lien, passer à la page suivante. */
    private static final Set<String> SAFE_ACTIONS = Set.of("GoTo", "URI", "Named");
    private static final Set<String> UNSAFE_ACTIONS = Set.of("JavaScript", "Launch", "SubmitForm", "ImportData", "GoToR", "GoToE", "Rendition",
            "Movie", "Sound", "RichMediaExecute", "GoTo3DView", "SetOCGState", "Hide", "ResetForm", "Thread", "Trans");
    private static final Set<String> FILE_ANNOTATIONS = Set.of("FileAttachment", "RichMedia", "Movie", "Sound", "Screen", "3D");
    private static final Set<String> SAFE_LINKS = Set.of("https", "http", "mailto", "tel");

    void inspect(Path file) throws IOException, RefusedFileException {
        try (InputStream content = Files.newInputStream(file)) {
            if (!Arrays.equals(content.readNBytes(START.length), START)) {
                throw new RefusedFileException(Reason.NOT_A_PDF);
            }
        }
        try (PDDocument document = Loader.loadPDF(file.toFile())) {
            if (document.isEncrypted()) {
                throw new RefusedFileException(Reason.LOCKED_PDF);
            }
            if (document.getNumberOfPages() == 0) {
                throw new RefusedFileException(Reason.NOT_A_PDF);
            }
            inspect(document.getDocument());
        } catch (InvalidPasswordException locked) {
            throw new RefusedFileException(Reason.LOCKED_PDF);
        } catch (IOException | RuntimeException unreadable) {
            throw new RefusedFileException(Reason.NOT_A_PDF);
        }
    }

    private static void inspect(COSDocument document) throws RefusedFileException {
        Set<COSBase> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        Deque<COSBase> waiting = new ArrayDeque<>();
        waiting.add(document.getTrailer());
        for (COSObjectKey key : Set.copyOf(document.getXrefTable().keySet())) {
            waiting.add(document.getObjectFromPool(key));
        }
        while (!waiting.isEmpty()) {
            COSBase next = waiting.poll();
            COSBase object = next instanceof COSObject reference ? reference.getObject() : next;
            if (object == null || !seen.add(object)) {
                continue;
            }
            if (object instanceof COSArray array) {
                array.forEach(item -> addTo(waiting, item));
            } else if (object instanceof COSDictionary dictionary) {
                inspect(dictionary);
                dictionary.getValues().forEach(value -> addTo(waiting, value));
            }
        }
    }

    private static void addTo(Deque<COSBase> waiting, COSBase value) {
        if (value instanceof COSObject || value instanceof COSArray || value instanceof COSDictionary) {
            waiting.add(value);
        }
    }

    private static void inspect(COSDictionary dictionary) throws RefusedFileException {
        for (COSName key : dictionary.keySet()) {
            if (SCRIPT_KEYS.contains(key.getName())) {
                throw new RefusedFileException(Reason.PDF_WITH_SCRIPT);
            }
            if (FILE_KEYS.contains(key.getName())) {
                throw new RefusedFileException(Reason.PDF_WITH_FILE);
            }
        }
        if (isPlainDictionary(dictionary, AUTOMATIC_ACTIONS)) {
            throw new RefusedFileException(Reason.PDF_WITH_SCRIPT);
        }
        if (isPlainDictionary(dictionary, ATTACHED_FILE)) {
            throw new RefusedFileException(Reason.PDF_WITH_FILE);
        }
        String type = dictionary.getNameAsString(COSName.TYPE, "");
        String action = dictionary.getNameAsString(COSName.S, "");
        if (UNSAFE_ACTIONS.contains(action) || type.equals("Action") && !SAFE_ACTIONS.contains(action)) {
            throw new RefusedFileException(Reason.PDF_WITH_SCRIPT);
        }
        if (action.equals("URI") && !isSafeLink(dictionary.getString(COSName.URI, ""))) {
            throw new RefusedFileException(Reason.PDF_WITH_SCRIPT);
        }
        if (type.equals("EmbeddedFile") || FILE_ANNOTATIONS.contains(dictionary.getNameAsString(COSName.SUBTYPE, ""))) {
            throw new RefusedFileException(Reason.PDF_WITH_FILE);
        }
    }

    /** Une police peut aussi nommer « AA » le dessin de deux lettres : c'est alors un flux, sans danger. */
    private static boolean isPlainDictionary(COSDictionary dictionary, COSName key) {
        return dictionary.getDictionaryObject(key) instanceof COSDictionary value && !(value instanceof COSStream);
    }

    private static boolean isSafeLink(String link) {
        int colon = link.indexOf(':');
        return colon < 0 || SAFE_LINKS.contains(link.substring(0, colon).strip().toLowerCase(Locale.ROOT));
    }
}

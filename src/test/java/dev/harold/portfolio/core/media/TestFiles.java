package dev.harold.portfolio.core.media;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;

/** Des fichiers fabriqués pour les tests. */
public final class TestFiles {

    /** Change un PDF avant son enregistrement. */
    @FunctionalInterface
    public interface PdfChange {
        void apply(PDDocument document) throws IOException;
    }

    private TestFiles() {
    }

    public static byte[] image(String format, int width, int height) {
        try {
            var output = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), format, output);
            return output.toByteArray();
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }

    /** Un PNG de quelques octets qui annonce une taille géante. */
    public static byte[] hugePng(int width, int height) {
        byte[] header = ByteBuffer.allocate(17).put("IHDR".getBytes(StandardCharsets.US_ASCII)).putInt(width).putInt(height)
                .put(new byte[] {8, 2, 0, 0, 0}).array();
        var checksum = new CRC32();
        checksum.update(header);
        byte[] end = {0, 0, 0, 0, 'I', 'E', 'N', 'D', (byte) 0xae, 0x42, 0x60, (byte) 0x82};
        return ByteBuffer.allocate(33 + end.length).put(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'})
                .putInt(13).put(header).putInt((int) checksum.getValue()).put(end).array();
    }

    public static byte[] pdf(PdfChange change) {
        try (var document = new PDDocument()) {
            document.addPage(new PDPage());
            change.apply(document);
            var output = new ByteArrayOutputStream();
            document.save(output);
            return output.toByteArray();
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }

    public static byte[] plainPdf() {
        return pdf(document -> { });
    }
}

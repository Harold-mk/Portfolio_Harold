package dev.harold.portfolio.core.media;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Optional;

/** SEC-14 : le format se lit dans les premiers octets du fichier, jamais dans son nom. */
enum ImageKind {
    JPEG, PNG, WEBP;

    private static final byte[] JPEG_START = HexFormat.of().parseHex("ffd8ff");
    private static final byte[] PNG_START = HexFormat.of().parseHex("89504e470d0a1a0a");
    private static final byte[] RIFF = "RIFF".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] WEBP_NAME = "WEBP".getBytes(StandardCharsets.US_ASCII);

    static Optional<ImageKind> of(Path file) throws IOException {
        try (InputStream content = Files.newInputStream(file)) {
            return of(content.readNBytes(12));
        }
    }

    static Optional<ImageKind> of(byte[] start) {
        if (has(start, 0, JPEG_START)) {
            return Optional.of(JPEG);
        }
        if (has(start, 0, PNG_START)) {
            return Optional.of(PNG);
        }
        // Entre les deux mots, quatre octets donnent la longueur du fichier.
        return has(start, 0, RIFF) && has(start, 8, WEBP_NAME) ? Optional.of(WEBP) : Optional.empty();
    }

    private static boolean has(byte[] content, int from, byte[] expected) {
        return content.length >= from + expected.length && Arrays.equals(content, from, from + expected.length, expected, 0, expected.length);
    }
}

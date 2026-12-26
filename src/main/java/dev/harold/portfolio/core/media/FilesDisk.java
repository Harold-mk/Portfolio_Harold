package dev.harold.portfolio.core.media;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import org.springframework.stereotype.Component;

/** Le disque où sont rangés les fichiers. La base et les copies sont sur le même. */
@Component
public class FilesDisk {

    /** En octets. */
    public record Space(long free, long total) {
    }

    private final FileProperties properties;

    FilesDisk(FileProperties properties) {
        this.properties = properties;
    }

    public Space space() {
        try {
            var disk = Files.getFileStore(properties.folder().toAbsolutePath());
            return new Space(disk.getUsableSpace(), disk.getTotalSpace());
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }
}

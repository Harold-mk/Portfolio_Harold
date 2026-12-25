package dev.harold.portfolio.core.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ImageWidthsTests {

    private static final String FILE = "a".repeat(32);
    private static final Picture PICTURE = new Picture(FILE, 1500, 1000);

    @TempDir
    private Path folder;

    private final TestImageTool.Recorder tool = new TestImageTool.Recorder();
    private ImageWidths widths;

    @BeforeEach
    void open() throws IOException {
        widths = new ImageWidths(mock(Images.class), new FileStore(new FileProperties(folder)), tool);
    }

    private void write(String name) throws IOException {
        Files.write(folder.resolve(name), TestFiles.image("png", 1500, 1000));
    }

    private List<String> names() throws IOException {
        try (var files = Files.list(folder)) {
            return files.map(file -> file.getFileName().toString()).sorted().toList();
        }
    }

    @Test
    @DisplayName("Q-02 : un téléphone reçoit une largeur proche de son écran")
    void widthsFitTheScreens() {
        assertThat(PICTURE.widths()).containsExactly(480, 720, 1080, 1500);
        assertThat(new Picture(FILE, 600, 400).widths()).containsExactly(480, 600);
        assertThat(PICTURE.nameFor(960)).isEqualTo(FILE + "-1080.webp");
    }

    @Test
    @DisplayName("Q-02 : une image envoyée avant un changement de largeurs reçoit celles qui manquent, et perd les anciennes")
    void oldImagesGetTheNewWidths() throws IOException {
        String other = "b".repeat(32) + "-960.webp";
        for (String name : List.of(FILE + "-480.webp", FILE + "-960.webp", FILE + "-1500.webp", other)) {
            write(name);
        }
        widths.complete(List.of(PICTURE));
        assertThat(tool.rewritten).containsExactly(720, 1080);
        // Un fichier que la base ne connaît pas n'est jamais touché.
        assertThat(names()).containsExactly(FILE + "-1080.webp", FILE + "-1500.webp", FILE + "-480.webp", FILE + "-720.webp", other);

        tool.rewritten.clear();
        widths.complete(List.of(PICTURE));
        assertThat(tool.rewritten).isEmpty();
    }

    @Test
    @DisplayName("Q-02 : une image dont le fichier manque n'empêche pas le site de démarrer")
    void aMissingFileIsSkipped() throws IOException {
        widths.complete(List.of(PICTURE));
        assertThat(names()).isEmpty();
    }
}

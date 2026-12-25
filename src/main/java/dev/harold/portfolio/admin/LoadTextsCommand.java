package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.page.ValidatedTexts;
import java.io.PrintStream;
import java.nio.file.Path;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Charge les textes validés depuis un fichier privé, jamais présent dans le dépôt. */
@Component
public class LoadTextsCommand {

    public static final String NAME = "load-texts";

    private final ValidatedTexts texts;
    private final JsonMapper json;

    LoadTextsCommand(ValidatedTexts texts, JsonMapper json) {
        this.texts = texts;
        this.json = json;
    }

    public void run(Path file, PrintStream output) {
        texts.load(json.readValue(file.toFile(), ValidatedTexts.File.class)).forEach((page, result) -> output.println(page.title() + " : " + switch (result) {
            case PUBLISHED -> "en ligne.";
            case COMPLETED -> "champs vides remplis. Relisez-les dans Pages, puis mettez le site à jour.";
            case UNCHANGED -> "rien à ajouter.";
        }));
    }
}

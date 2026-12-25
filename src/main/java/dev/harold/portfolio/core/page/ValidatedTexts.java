package dev.harold.portfolio.core.page;

import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.settings.SiteSettings;
import dev.harold.portfolio.core.settings.SiteSettings.Setting;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Charge les textes validés, gardés hors du dépôt. Un texte déjà écrit dans l'administration n'est jamais remplacé. */
@Service
public class ValidatedTexts {

    /**
     * Le contenu du fichier privé.
     *
     * @param pages    par page, puis par champ
     * @param settings le nom complet, et les coordonnées si elles sont connues
     */
    public record File(Map<EditablePage, Map<String, Text>> pages, Map<Setting, String> settings) {

        public File {
            pages = pages == null ? Map.of() : pages;
            settings = settings == null ? Map.of() : settings;
        }
    }

    public enum Result {
        /** La page n'avait aucun texte : elle est en ligne. */
        PUBLISHED,
        /** Ses champs vides sont remplis, dans le brouillon seulement : Harold relit, puis met à jour. */
        COMPLETED,
        UNCHANGED
    }

    private final Pages pages;
    private final SiteSettings settings;

    ValidatedTexts(Pages pages, SiteSettings settings) {
        this.pages = pages;
        this.settings = settings;
    }

    @Transactional
    public Map<EditablePage, Result> load(File file) {
        file.settings().forEach((setting, value) -> {
            if (settings.get(setting).isEmpty() && value != null && !value.isBlank()) {
                settings.change(setting, value, null);
            }
        });
        var results = new EnumMap<EditablePage, Result>(EditablePage.class);
        file.pages().forEach((id, texts) -> results.put(id, load(id, texts)));
        return results;
    }

    private Result load(EditablePage id, Map<String, Text> validated) {
        Page page = pages.get(id);
        var texts = new LinkedHashMap<>(page.draft().texts());
        // Un texte écrit dans une seule langue reste tel quel : la traduction du fichier ne serait plus la sienne.
        validated.forEach((field, text) -> texts.computeIfPresent(field, (name, written) -> written.isEmpty() ? text : written));
        PageContent completed = new PageContent(texts, page.draft().searchShown()).of(id);
        if (completed.equals(page.draft())) {
            return Result.UNCHANGED;
        }
        boolean wasEmpty = page.published() == null && page.draft().texts().values().stream().allMatch(Text::isEmpty);
        Page saved = pages.save(id, page.version(), completed, false);
        if (!wasEmpty || !saved.missing().isEmpty()) {
            return Result.COMPLETED;
        }
        pages.publish(id, saved.version(), null);
        return Result.PUBLISHED;
    }
}

package dev.harold.portfolio.core.media;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.Text;
import java.util.UUID;
import org.springframework.util.StringUtils;

/**
 * Une image de Médias.
 *
 * @param name      nom d'origine du fichier, montré seulement dans l'administration
 * @param weight    poids de la plus grande version, en octets
 * @param picture   l'image elle-même
 * @param english   la même image avec ses textes en anglais, ou rien
 * @param french    ce que montre l'image
 * @param inEnglish ce que montre l'image, en anglais
 */
public record Image(UUID id, String name, long weight, Picture picture, Picture english, String french, String inEnglish) {

    /** Ce que montre l'image, dans les deux langues. */
    public Text description() {
        return new Text(french, inEnglish);
    }

    /** L'image avec ses textes dans cette langue, si elle existe. */
    public Picture picture(Language language) {
        return language == Language.ENGLISH && english != null ? english : picture;
    }

    public boolean isDescribed() {
        return StringUtils.hasText(french) && StringUtils.hasText(inEnglish);
    }
}

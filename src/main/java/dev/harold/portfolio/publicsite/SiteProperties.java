package dev.harold.portfolio.publicsite;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Réglages du site public.
 *
 * @param showComponents affiche la page des composants, seulement sur l'ordinateur de développement
 * @param links          coordonnées du pied de page. Inventées jusqu'à l'étape 3, où elles viendront de l'administration
 */
@ConfigurationProperties("site")
public record SiteProperties(@DefaultValue("false") boolean showComponents, Links links) {

    public record Links(String email, String github, String linkedin) {
    }
}

package dev.harold.portfolio.publicsite;

import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Réglages du site public.
 *
 * @param address        adresse du site, citée en entier dans l'en-tête des pages (Q-05)
 * @param showComponents affiche la page des composants, seulement sur l'ordinateur de développement
 */
@ConfigurationProperties("site")
public record SiteProperties(URI address, @DefaultValue("false") boolean showComponents) {
}

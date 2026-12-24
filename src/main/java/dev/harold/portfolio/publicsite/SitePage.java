package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/** Les pages du site public, avec leur adresse dans chaque langue (V-01). */
public enum SitePage {

    HOME("", "", "page.home"),
    ABOUT("a-propos", "about", "page.about"),
    WORK("realisations", "work", "page.work"),
    BLOG("blog", "blog", "page.blog"),
    CONTACT("contact", "contact", "page.contact"),
    LEGAL_NOTICE("mentions-legales", "legal-notice", "page.legal-notice"),
    PRIVACY_POLICY("politique-de-confidentialite", "privacy-policy", "page.privacy-policy"),

    /** Montre les composants communs. Réservée au développement. */
    COMPONENTS("composants", "components", "page.components");

    /** Les cinq pages du menu, dans l'ordre fixé par le design system. */
    public static final List<SitePage> MENU = List.of(HOME, ABOUT, WORK, BLOG, CONTACT);

    private final String frenchSlug;
    private final String englishSlug;
    private final String messageKey;

    SitePage(String frenchSlug, String englishSlug, String messageKey) {
        this.frenchSlug = frenchSlug;
        this.englishSlug = englishSlug;
        this.messageKey = messageKey;
    }

    public String messageKey() {
        return messageKey;
    }

    public String path(Language language) {
        String slug = slug(language);
        return slug.isEmpty() ? "/" + language.code() : "/" + language.code() + "/" + slug;
    }

    static Optional<SitePage> find(Language language, String slug) {
        return Arrays.stream(values()).filter(page -> page.slug(language).equals(slug)).findFirst();
    }

    private String slug(Language language) {
        return language == Language.FRENCH ? frenchSlug : englishSlug;
    }
}

package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.settings.SiteSettings;
import dev.harold.portfolio.core.settings.SiteSettings.Setting;
import java.util.Map;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Component;
import org.springframework.ui.Model;

/** Ce qui entoure chaque page : l'en-tête, le pied de page, et ce que lit un moteur de recherche (Q-05). */
@Component
class PageFrame {

    /**
     * @param title       le titre entier, tel que Google le lit
     * @param description une phrase pour Google, ou rien
     * @param paths       l'adresse de la même page dans chaque langue
     */
    record Head(String title, String description, Map<Language, String> paths) {
    }

    /** L'image d'un lien partagé, quand la page a la sienne. @param description ce qu'elle montre */
    record Share(String address, String description) {
    }

    /** Un lien vide est absent du pied de page. */
    record FooterLinks(String email, String github, String linkedin) {
    }

    private final SiteProperties properties;
    private final SiteSettings settings;
    private final MessageSource texts;

    PageFrame(SiteProperties properties, SiteSettings settings, MessageSource texts) {
        this.properties = properties;
        this.settings = settings;
        this.texts = texts;
    }

    /** Le nom d'une page dans le menu. */
    String name(SitePage page, Language language) {
        return texts.getMessage(page.messageKey(), null, language.locale());
    }

    /** « Prévision de trafic · Harold ». Le nom complet, s'il est chargé, ne paraît qu'ici et dans les pages légales (D-3.2). */
    String signed(String title, Language language) {
        return title + " · " + owner(language);
    }

    /** Le nom complet de Harold, ou son prénom tant qu'il n'est pas chargé. */
    String owner(Language language) {
        String fullName = settings.get(Setting.FULL_NAME);
        return fullName.isEmpty() ? texts.getMessage("site.owner", null, language.locale()) : fullName;
    }

    void fill(Model model, Language language, SitePage page, Head head) {
        fill(model, language, page, head.title(), head.paths());
        model.addAttribute("description", head.description());
        model.addAttribute("siteAddress", properties.address());
    }

    /** Une page de l'administration, posée dans un cadre : elle n'a pas d'adresse publique à citer. */
    void fillPreview(Model model, Language language, SitePage page, String title, Map<Language, String> paths) {
        fill(model, language, page, title, paths);
        model.addAttribute("preview", true);
    }

    /** Une page de message n'a pas d'adresse à elle : aucun moteur de recherche ne la garde. Le lien de langue mène à l'accueil. */
    void fillMessage(Model model, Language language, String title) {
        fill(model, language, null, signed(title, language), SitePage.HOME.paths());
        model.addAttribute("unlisted", true);
    }

    private void fill(Model model, Language language, SitePage page, String title, Map<Language, String> paths) {
        model.addAttribute("language", language);
        model.addAttribute("page", page);
        model.addAttribute("menu", SitePage.MENU);
        model.addAttribute("links", new FooterLinks(settings.get(Setting.EMAIL), settings.get(Setting.GITHUB), settings.get(Setting.LINKEDIN)));
        model.addAttribute("title", title);
        model.addAttribute("path", paths.get(language));
        model.addAttribute("frenchPath", paths.get(Language.FRENCH));
        model.addAttribute("englishPath", paths.get(Language.ENGLISH));
        model.addAttribute("otherPath", paths.get(language.other()));
    }
}

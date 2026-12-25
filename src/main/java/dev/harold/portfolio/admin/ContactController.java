package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.settings.SiteSettings;
import dev.harold.portfolio.core.settings.SiteSettings.Setting;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Coordonnées du pied de page (A-03). Il faut une session et son jeton. */
@RestController
@RequestMapping("/api/contact")
class ContactController {

    /** Une coordonnée jamais écrite est vide. À l'envoi, une coordonnée absente ne change pas. */
    record Contact(String email, String linkedin, String github) {
    }

    private final SiteSettings settings;

    ContactController(SiteSettings settings) {
        this.settings = settings;
    }

    @GetMapping
    Contact contact() {
        return new Contact(settings.get(Setting.EMAIL), settings.get(Setting.LINKEDIN), settings.get(Setting.GITHUB));
    }

    @PostMapping
    Contact change(@RequestBody Contact form, HttpServletRequest request) {
        String device = RequestVisitor.of(request).deviceName();
        change(Setting.EMAIL, form.email(), device);
        change(Setting.LINKEDIN, form.linkedin(), device);
        change(Setting.GITHUB, form.github(), device);
        return contact();
    }

    private void change(Setting setting, String value, String device) {
        if (value != null) {
            settings.change(setting, Texts.of(value), device);
        }
    }
}

package dev.harold.portfolio.admin;

import dev.harold.portfolio.admin.AdminProperties.Place;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.publicsite.MessagePages;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.webmvc.autoconfigure.error.ErrorViewResolver;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.ModelAndView;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.ISpringTemplateEngine;

/** SEC-13 : une adresse inconnue de l'administration montre la même phrase que le site, sans le menu ni les liens du site public. */
@Component
@ConditionalOnWebApplication
@Order(1)
class AdminErrorPages implements ErrorViewResolver {

    private final AdminProperties properties;
    private final MessagePages messages;
    private final ISpringTemplateEngine templates;

    AdminErrorPages(AdminProperties properties, MessagePages messages, ISpringTemplateEngine templates) {
        this.properties = properties;
        this.messages = messages;
        this.templates = templates;
    }

    @Override
    public ModelAndView resolveErrorView(HttpServletRequest request, HttpStatus status, Map<String, Object> model) {
        Place place = properties.place(request);
        if (place == Place.SITE) {
            return null;
        }
        // L'adresse d'Umami n'a pas d'accueil à elle : le lien mène à l'administration.
        Map<String, Object> home = Map.of("home", place == Place.VISITS ? properties.address() + "/" : "/");
        return new ModelAndView(status.is4xxClientError()
                ? MessagePages.html(templates.process("admin-not-found", new Context(Language.FRENCH.locale(), home)).getBytes(StandardCharsets.UTF_8))
                : messages.unavailable(Language.FRENCH));
    }
}

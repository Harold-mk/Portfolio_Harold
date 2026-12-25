package dev.harold.portfolio.publicsite;

import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.resource.ResourceUrlProvider;
import org.thymeleaf.context.IExpressionContext;
import org.thymeleaf.context.IWebContext;
import org.thymeleaf.linkbuilder.AbstractLinkBuilder;
import org.thymeleaf.spring6.SpringTemplateEngine;

/**
 * Ajoute l'empreinte d'un fichier à son adresse dans une page préparée à l'avance. Pour une page demandée par un navigateur,
 * Spring le fait déjà en écrivant la réponse. Ici, il n'y a pas encore de réponse.
 */
@Component
@ConditionalOnWebApplication
class AssetLinks extends AbstractLinkBuilder {

    private final ResourceUrlProvider files;

    AssetLinks(ResourceUrlProvider files, SpringTemplateEngine templates) {
        this.files = files;
        setOrder(1);
        templates.addLinkBuilder(this);
    }

    @Override
    public String buildLink(IExpressionContext context, String base, Map<String, Object> parameters) {
        if (context instanceof IWebContext || base == null || !base.startsWith("/assets/")) {
            return null;
        }
        String address = files.getForLookupPath(base);
        if (address == null) {
            throw new IllegalArgumentException("Le fichier " + base + " n'existe pas");
        }
        return address;
    }
}

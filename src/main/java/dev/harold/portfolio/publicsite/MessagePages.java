package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.EnumMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.View;

/**
 * Ce que voit un visiteur quand le site ne peut pas répondre (SEC-13). Les deux pages sont prêtes avant l'erreur : les montrer ne demande ni base,
 * ni gabarit. « Je reviens vite. » est aussi montrée par Caddy, avec les mêmes fichiers, quand le site est arrêté.
 */
@Component
@ConditionalOnWebApplication
public class MessagePages {

    /** Le dossier de « Je reviens vite. ». Caddy en a une copie. */
    static final String UNAVAILABLE_FOLDER = "/unavailable/";

    private static final Logger LOG = LoggerFactory.getLogger(MessagePages.class);

    private final PreparedPages pages;
    private final Map<Language, byte[]> unavailable = new EnumMap<>(Language.class);

    MessagePages(PreparedPages pages) {
        this.pages = pages;
        for (Language language : Language.values()) {
            try {
                unavailable.put(language, new ClassPathResource(UNAVAILABLE_FOLDER + language.code() + ".html").getContentAsByteArray());
            } catch (IOException missing) {
                throw new UncheckedIOException(missing);
            }
        }
    }

    /** @param path l'adresse demandée, qui décide de la langue */
    View forVisitor(HttpStatusCode status, String path, HttpServletRequest request) {
        Language language = Language.of(path, request.getHeader(HttpHeaders.ACCEPT_LANGUAGE));
        if (status.is4xxClientError()) {
            try {
                return html(pages.find(PublicPages.NOT_FOUND + language.code()).orElseThrow().html());
            } catch (RuntimeException neverPrepared) {
                LOG.warn("La page introuvable n'est pas prête : la page indisponible la remplace.");
            }
        }
        return html(unavailable.get(language));
    }

    /** « Je reviens vite. », pour l'administration aussi. */
    public View unavailable(Language language) {
        return html(unavailable.get(language));
    }

    /** Une page déjà écrite, que personne ne garde en mémoire. */
    public static View html(byte[] page) {
        return (model, request, response) -> {
            response.setContentType(MediaType.TEXT_HTML_VALUE);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noStore().getHeaderValue());
            response.getOutputStream().write(page);
        };
    }
}

package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import java.util.Locale;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.UrlHandlerFilter;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.i18n.AbstractLocaleResolver;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(SiteProperties.class)
class PublicSiteConfiguration {

    /** V-01 : l'adresse décide de la langue des textes. Ailleurs, c'est le navigateur (R-01). */
    @Bean
    LocaleResolver localeResolver() {
        return new AbstractLocaleResolver() {
            @Override
            public Locale resolveLocale(HttpServletRequest request) {
                String[] segments = request.getRequestURI().split("/");
                return Language.fromCode(segments.length > 1 ? segments[1] : "")
                        .orElseGet(() -> Language.preferredBy(request.getHeader(HttpHeaders.ACCEPT_LANGUAGE)))
                        .locale();
            }

            @Override
            public void setLocale(HttpServletRequest request, HttpServletResponse response, Locale locale) {
                throw new UnsupportedOperationException("La langue change avec l'adresse de la page");
            }
        };
    }

    /** /fr/contact/ mène à /fr/contact : une page n'a qu'une adresse. */
    @Bean
    UrlHandlerFilter trailingSlashFilter() {
        return UrlHandlerFilter.trailingSlashHandler("/fr/**", "/en/**")
                .redirect(HttpStatus.PERMANENT_REDIRECT)
                .build();
    }
}

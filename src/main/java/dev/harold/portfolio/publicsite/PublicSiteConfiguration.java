package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.SecurityHeaders;
import java.util.Locale;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.filter.UrlHandlerFilter;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.i18n.AbstractLocaleResolver;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Configuration(proxyBeanMethods = false)
@ConditionalOnWebApplication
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

    /**
     * SEC-10 : les protections du navigateur valent aussi pour les visiteurs. Le site public n'a ni session ni cookie.
     * L'administration a ses propres règles, lues avant celles-ci. Ses fichiers sont introuvables ici (A-01).
     */
    @Bean
    SecurityFilterChain publicFilters(HttpSecurity http) throws Exception {
        return http
                .authorizeHttpRequests(requests -> requests.requestMatchers("/assets/admin/**").denyAll().anyRequest().permitAll())
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint((request, response, exception) -> response.sendError(HttpStatus.NOT_FOUND.value())))
                .headers(SecurityHeaders::apply)
                // Une page publique se garde en mémoire : elle ne contient rien de privé.
                .headers(headers -> headers.cacheControl(HeadersConfigurer.CacheControlConfig::disable))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .build();
    }
}

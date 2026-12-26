package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.SecurityHeaders;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Locale;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.autoconfigure.error.ErrorViewResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.filter.UrlHandlerFilter;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.i18n.AbstractLocaleResolver;

@Configuration(proxyBeanMethods = false)
@ConditionalOnWebApplication
@EnableConfigurationProperties(SiteProperties.class)
class PublicSiteConfiguration {

    /** V-01 : l'adresse décide de la langue des textes. */
    @Bean
    LocaleResolver localeResolver() {
        return new AbstractLocaleResolver() {
            @Override
            public Locale resolveLocale(HttpServletRequest request) {
                return Language.of(request.getRequestURI(), request.getHeader(HttpHeaders.ACCEPT_LANGUAGE)).locale();
            }

            @Override
            public void setLocale(HttpServletRequest request, HttpServletResponse response, Locale locale) {
                throw new UnsupportedOperationException("La langue change avec l'adresse de la page");
            }
        };
    }

    /**
     * SEC-13 : une page du site à la place de la page d'erreur anglaise de Spring Boot. Elle passe après celle de l'administration.
     * Un script reçoit toujours une réponse courte, sans page.
     */
    @Bean
    @Order(2)
    ErrorViewResolver visitorErrors(MessagePages messages) {
        return (request, status, model) -> {
            String path = (String) request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
            return new ModelAndView(messages.forVisitor(status, path, request));
        };
    }

    /** Les fichiers de « Je reviens vite. », à une adresse que Caddy garde quand le site est arrêté. Le navigateur ne les retient pas. */
    @Bean
    WebMvcConfigurer unavailableFiles() {
        return new WebMvcConfigurer() {
            @Override
            public void addResourceHandlers(ResourceHandlerRegistry registry) {
                registry.addResourceHandler(MessagePages.UNAVAILABLE_FOLDER + "**").addResourceLocations("classpath:/static/assets/").setCacheControl(CacheControl.noCache());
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

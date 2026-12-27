package dev.harold.portfolio.admin;

import dev.harold.portfolio.admin.Factors.Action;
import dev.harold.portfolio.core.SecurityHeaders;
import dev.harold.portfolio.core.access.SignIn;
import dev.harold.portfolio.core.journal.Journal;
import jakarta.servlet.DispatcherType;
import java.time.Clock;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.web.servlet.ServletContextInitializer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.StaticHeadersWriter;

/** Les droits de l'administration. Ce qui n'est pas écrit ici est refusé. */
@Configuration(proxyBeanMethods = false)
class AdminSecurity {

    private final HttpSessionCsrfTokenRepository tokens = new HttpSessionCsrfTokenRepository();
    private final XorCsrfTokenRequestAttributeHandler tokenHandler = new XorCsrfTokenRequestAttributeHandler();
    private final HttpSessionSecurityContextRepository contexts = new HttpSessionSecurityContextRepository();

    @Bean
    AdminSessions adminSessions(Clock clock) {
        var newToken = new CsrfAuthenticationStrategy(tokens);
        newToken.setRequestHandler(tokenHandler);
        var strategy = new CompositeSessionAuthenticationStrategy(List.of(new ChangeSessionIdAuthenticationStrategy(), newToken));
        return new AdminSessions(contexts, strategy, clock);
    }

    @Bean
    @ConditionalOnWebApplication
    AdminHostMapping adminHostMapping(AdminProperties properties) {
        return new AdminHostMapping(properties);
    }

    @Bean
    @ConditionalOnWebApplication
    ServletContextInitializer secureSessionCookie(AdminProperties properties) {
        return context -> {
            var cookie = context.getSessionCookieConfig();
            cookie.setName(AdminProperties.cookieName("session", properties.secureCookies()));
            cookie.setSecure(properties.secureCookies());
        };
    }

    /** SEC-19 : à l'adresse d'Umami, le site ne répond qu'à Caddy. Ni session, ni cookie de l'administration. */
    @Bean
    @ConditionalOnWebApplication
    @Order(0)
    SecurityFilterChain visitsFilters(HttpSecurity http, AdminProperties properties) throws Exception {
        return http
                .securityMatcher(properties::isVisitsHost)
                .authorizeHttpRequests(requests -> requests
                        .dispatcherTypeMatchers(DispatcherType.FORWARD, DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, VisitsDoorController.PATH).permitAll()
                        .anyRequest().denyAll())
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint((request, response, exception) -> response.sendError(HttpStatus.NOT_FOUND.value())))
                .headers(SecurityHeaders::apply)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .build();
    }

    @Bean
    @ConditionalOnWebApplication
    @Order(1)
    SecurityFilterChain adminFilters(HttpSecurity http, AdminProperties properties, AdminSessions sessions, AdminErrors errors,
                                     SignIn signIn, Journal journal, Clock clock) throws Exception {
        return http
                .securityMatcher(properties::isAdminHost)
                .authorizeHttpRequests(requests -> requests
                        .dispatcherTypeMatchers(DispatcherType.FORWARD, DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/assets/**", "/unavailable/**", AdminPageController.SIGN_IN, AdminPageController.ACCESS_LINK, "/api/session")
                        .permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/sign-in/password", "/api/access-link").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/sign-in/code").hasAuthority(Factors.PASSWORD)
                        .requestMatchers(HttpMethod.POST, "/api/session/extend", "/api/sign-out").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/setup/**").hasAuthority(Factors.ACCESS_LINK)
                        .requestMatchers(HttpMethod.POST, "/api/security/password").access(Factors.confirmed(Action.PASSWORD, clock))
                        .requestMatchers(HttpMethod.POST, "/api/security/phone/**").access(Factors.confirmed(Action.PHONE, clock))
                        .requestMatchers(HttpMethod.POST, "/api/security/backup-codes").access(Factors.confirmed(Action.BACKUP_CODES, clock))
                        .requestMatchers("/api/**").access(Factors.signedIn())
                        .requestMatchers(HttpMethod.GET, AdminPageController.SECTIONS.toArray(String[]::new)).access(Factors.signedIn())
                        .requestMatchers(HttpMethod.GET, AdminPageController.ARTICLE_EDITOR + "*", AdminPageController.PROJECT_EDITOR + "*",
                                AdminPageController.PAGE_EDITOR + "*", AdminPageController.MESSAGE + "*",
                                PreviewController.FRENCH + PreviewController.ARTICLES + "*", PreviewController.ENGLISH + PreviewController.ARTICLES + "*",
                                PreviewController.FRENCH + PreviewController.PROJECTS + "*", PreviewController.ENGLISH + PreviewController.PROJECTS + "*",
                                PreviewController.FRENCH + PreviewController.PAGES + "*", PreviewController.ENGLISH + PreviewController.PAGES + "*")
                        .access(Factors.signedIn())
                        .requestMatchers(HttpMethod.GET, VisitsController.PATH).access(Factors.signedIn())
                        .anyRequest().denyAll())
                .securityContext(context -> context.securityContextRepository(contexts))
                .csrf(csrf -> csrf.csrfTokenRepository(tokens).csrfTokenRequestHandler(tokenHandler))
                .exceptionHandling(handling -> handling.authenticationEntryPoint(errors).accessDeniedHandler(errors))
                .headers(headers -> SecurityHeaders.applyToAdministration(headers, PreviewController::isPreview)
                        // A-01 : aucune page de l'administration n'entre dans Google.
                        .addHeaderWriter(new StaticHeadersWriter("X-Robots-Tag", "noindex, nofollow")))
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .addFilterBefore(new SessionLifetimeFilter(sessions, signIn, journal, clock), SecurityContextHolderFilter.class)
                .build();
    }
}

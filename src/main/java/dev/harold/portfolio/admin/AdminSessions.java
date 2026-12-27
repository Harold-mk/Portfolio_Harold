package dev.harold.portfolio.admin;

import dev.harold.portfolio.admin.Factors.Action;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.FactorGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.util.WebUtils;

/** Ouvre, complète et ferme une session. À chaque preuve donnée, Spring Security change son identifiant et son jeton (SEC-04, SEC-09). */
class AdminSessions {

    /** Ce que gardent les écrans en plusieurs étapes. Effacé à chaque changement de session. */
    static final String DRAFT = "draft";

    private static final String OPEN = OpenSession.class.getName();
    private static final String CLOSING = OpenSession.Closing.class.getName();
    private static final String ACCOUNT = "administrator";
    /** L'application ferme la session la première, pour pouvoir dire pourquoi. */
    private static final Duration FORGOTTEN_AFTER = OpenSession.INACTIVITY.plusMinutes(5);

    private final SecurityContextRepository contexts;
    private final SessionAuthenticationStrategy strategy;
    private final Clock clock;

    AdminSessions(SecurityContextRepository contexts, SessionAuthenticationStrategy strategy, Clock clock) {
        this.contexts = contexts;
        this.strategy = strategy;
        this.clock = clock;
    }

    Optional<OpenSession> current(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        return session == null ? Optional.empty() : Optional.ofNullable((OpenSession) session.getAttribute(OPEN));
    }

    /** Ouvre une session avec ces preuves. Une session déjà ouverte dans ce navigateur est remplacée. */
    void open(UUID stamp, HttpServletRequest request, HttpServletResponse response, String... factors) {
        List<GrantedAuthority> authorities = Arrays.stream(factors).map(this::issue).toList();
        HttpSession session = request.getSession();
        strategy.onAuthentication(authentication(authorities), request, response);
        current(request).ifPresent(OpenSession::close);
        session.removeAttribute(DRAFT);
        session.setAttribute(OPEN, new OpenSession(stamp, clock.instant()));
        session.setMaxInactiveInterval((int) FORGOTTEN_AFTER.toSeconds());
        save(authorities, request, response);
    }

    /** SEC-05 : la confirmation remplace celle d'avant, pour qu'il n'y en ait jamais deux. */
    void confirm(Action action, HttpServletRequest request, HttpServletResponse response) {
        synchronized (WebUtils.getSessionMutex(request.getSession())) {
            request.getSession().removeAttribute(DRAFT);
            // Le mot de passe vient d'être redemandé : comme après une connexion, l'ancien numéro de session ne vaut plus rien.
            request.changeSessionId();
            save(join(withoutConfirmation(authorities(request)), issue(action.authority())), request, response);
        }
    }

    /** SEC-05 : une confirmation ne sert qu'une fois, même si deux demandes arrivent ensemble. */
    void useConfirmation(Action action, HttpServletRequest request, HttpServletResponse response) {
        synchronized (WebUtils.getSessionMutex(request.getSession())) {
            Collection<? extends GrantedAuthority> authorities = authorities(request);
            if (!Factors.has(authorities, action.authority())) {
                throw new AccessDeniedException("Cette confirmation a déjà servi");
            }
            save(withoutConfirmation(authorities), request, response);
            request.getSession().removeAttribute(DRAFT);
        }
    }

    void close(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            current(request).ifPresent(OpenSession::close);
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
    }

    /** Ferme la session et garde la raison, que la page de connexion montrera une fois. */
    void close(OpenSession.Closing closing, HttpServletRequest request) {
        close(request);
        request.getSession().setAttribute(CLOSING, closing);
    }

    OpenSession.Closing takeClosing(HttpServletRequest request) {
        HttpSession session = request.getSession();
        var closing = (OpenSession.Closing) session.getAttribute(CLOSING);
        session.removeAttribute(CLOSING);
        return closing;
    }

    private Collection<? extends GrantedAuthority> authorities(HttpServletRequest request) {
        return contexts.loadDeferredContext(request).get().getAuthentication().getAuthorities();
    }

    private void save(Collection<? extends GrantedAuthority> authorities, HttpServletRequest request, HttpServletResponse response) {
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication(authorities));
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
    }

    private GrantedAuthority issue(String authority) {
        return FactorGrantedAuthority.withAuthority(authority).issuedAt(clock.instant()).build();
    }

    private static UsernamePasswordAuthenticationToken authentication(Collection<? extends GrantedAuthority> authorities) {
        return UsernamePasswordAuthenticationToken.authenticated(ACCOUNT, null, authorities);
    }

    private static List<GrantedAuthority> withoutConfirmation(Collection<? extends GrantedAuthority> authorities) {
        return authorities.stream()
                .filter(granted -> Arrays.stream(Action.values()).noneMatch(action -> action.authority().equals(granted.getAuthority())))
                .<GrantedAuthority>map(granted -> granted)
                .toList();
    }

    private static List<GrantedAuthority> join(List<GrantedAuthority> authorities, GrantedAuthority added) {
        return Stream.concat(authorities.stream(), Stream.of(added)).toList();
    }
}

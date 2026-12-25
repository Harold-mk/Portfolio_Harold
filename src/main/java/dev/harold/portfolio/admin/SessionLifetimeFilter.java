package dev.harold.portfolio.admin;

import dev.harold.portfolio.admin.OpenSession.Closing;
import dev.harold.portfolio.core.access.SignIn;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * SEC-04 : une session se ferme après 30 minutes sans activité, après 12 heures dans tous les cas,
 * et dès que le mot de passe change ou que l'accès est rétabli. Le contrôle a lieu avant toute action.
 */
class SessionLifetimeFilter extends OncePerRequestFilter {

    private final AdminSessions sessions;
    private final SignIn signIn;
    private final Journal journal;
    private final Clock clock;

    SessionLifetimeFilter(AdminSessions sessions, SignIn signIn, Journal journal, Clock clock) {
        this.sessions = sessions;
        this.signIn = signIn;
        this.journal = journal;
        this.clock = clock;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Optional<OpenSession> current = sessions.current(request);
        if (current.isPresent()) {
            Instant now = clock.instant();
            Optional<Closing> closing = closingOf(current.get(), now);
            boolean onlyAsking = SessionController.isStatusRequest(request);
            if (closing.isPresent()) {
                sessions.close(closing.get(), request);
                if (closing.get() != Closing.ACCESS_CHANGED) {
                    journal.record(JournalAction.SESSION_EXPIRED, RequestVisitor.of(request).deviceName());
                }
                if (AdminErrors.isAction(request) && !onlyAsking) {
                    AdminErrors.write(response, HttpStatus.UNAUTHORIZED, "SESSION");
                    return;
                }
            } else if (!onlyAsking) {
                // Demander l'état de la session ne la prolonge pas : un onglet oublié ne la garde pas ouverte.
                current.get().touch(now);
            }
        }
        chain.doFilter(request, response);
    }

    private Optional<Closing> closingOf(OpenSession session, Instant now) {
        if (!now.isBefore(session.endsAt())) {
            return Optional.of(Closing.TOO_LONG);
        }
        if (!now.isBefore(session.inactiveAt())) {
            return Optional.of(Closing.INACTIVITY);
        }
        boolean changed = session.stamp() != null && !signIn.isCurrent(session.stamp());
        return changed ? Optional.of(Closing.ACCESS_CHANGED) : Optional.empty();
    }
}

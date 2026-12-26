package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.AccessLinks;
import dev.harold.portfolio.core.access.Attempt;
import dev.harold.portfolio.core.access.SignIn;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** U-09 : connexion, déconnexion et état de la session. */
@RestController
class SessionController {

    private static final String STATUS = "/api/session";

    enum Step { SIGNED_OUT, CODE, ACCESS_LINK, SIGNED_IN }

    /**
     * État de la session, demandé par l'écran.
     *
     * @param token      à renvoyer avec chaque action (SEC-09)
     * @param closing    pourquoi la session vient de se fermer
     * @param inactiveIn secondes avant la fermeture pour inactivité
     * @param endsIn     secondes avant la fermeture après 12 heures
     */
    record View(Step step, String token, OpenSession.Closing closing, Long inactiveIn, Long endsIn) {
    }

    record PasswordForm(String email, String password) {
    }

    record LinkForm(String token) {
    }

    private final SignIn signIn;
    private final AccessLinks links;
    private final AdminSessions sessions;
    private final AdminProperties properties;
    private final Journal journal;
    private final Clock clock;

    SessionController(SignIn signIn, AccessLinks links, AdminSessions sessions, AdminProperties properties, Journal journal, Clock clock) {
        this.signIn = signIn;
        this.links = links;
        this.sessions = sessions;
        this.properties = properties;
        this.journal = journal;
        this.clock = clock;
    }

    static boolean isStatusRequest(HttpServletRequest request) {
        return "GET".equals(request.getMethod()) && STATUS.equals(request.getRequestURI());
    }

    @GetMapping(STATUS)
    View status(HttpServletRequest request, CsrfToken token) {
        Instant now = clock.instant();
        return sessions.current(request)
                .map(session -> new View(step(), token.getToken(), null,
                        Duration.between(now, session.inactiveAt()).toSeconds(), Duration.between(now, session.endsAt()).toSeconds()))
                .orElseGet(() -> new View(Step.SIGNED_OUT, token.getToken(), sessions.takeClosing(request), null, null));
    }

    @PostMapping("/api/sign-in/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void password(@RequestBody PasswordForm form, HttpServletRequest request, HttpServletResponse response) {
        if (!StringUtils.hasText(form.email()) || !StringUtils.hasLength(form.password())) {
            throw new ProblemException(Problem.of("MISSING"));
        }
        Attempt attempt = signIn.checkPassword(form.email(), form.password(), RequestVisitor.of(request));
        switch (attempt) {
            case Attempt.Accepted(var stamp) -> sessions.open(stamp, request, response, Factors.PASSWORD);
            default -> throw refusal(attempt, request, sessions);
        }
    }

    @PostMapping("/api/sign-in/code")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void code(@RequestBody SecondFactorForm form, HttpServletRequest request, HttpServletResponse response) {
        OpenSession session = sessions.current(request).orElseThrow();
        Attempt attempt = signIn.checkCode(form.toFactor(), session.stamp(), RequestVisitor.of(request));
        switch (attempt) {
            case Attempt.Entered(var stamp, var deviceToken) -> {
                sessions.open(stamp, request, response, Factors.PASSWORD, Factors.CODE);
                response.addHeader(HttpHeaders.SET_COOKIE, RequestVisitor.cookie(deviceToken, properties.secureCookies()).toString());
            }
            default -> throw refusal(attempt, request, sessions);
        }
    }

    /** Rester connecté : la demande elle-même prolonge la session. */
    @PostMapping("/api/session/extend")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void extend() {
    }

    @PostMapping("/api/sign-out")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void signOut(HttpServletRequest request) {
        if (step() == Step.SIGNED_IN) {
            journal.record(JournalAction.SIGNED_OUT, RequestVisitor.of(request).deviceName());
        }
        sessions.close(request);
    }

    /** SEC-06 : le lien affiché par la commande du serveur. */
    @PostMapping("/api/access-link")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void accessLink(@RequestBody LinkForm form, HttpServletRequest request, HttpServletResponse response) {
        if (!StringUtils.hasText(form.token()) || !links.open(form.token(), RequestVisitor.of(request))) {
            throw new ProblemException(Problem.of("LINK_EXPIRED"));
        }
        sessions.open(null, request, response, Factors.ACCESS_LINK);
    }

    /** Un accès bloqué ferme aussi la session en cours. */
    static ProblemException refusal(Attempt attempt, HttpServletRequest request, AdminSessions sessions) {
        return new ProblemException(switch (attempt) {
            case Attempt.Refused(var reason, var remaining) -> Problem.refused(reason.name(), remaining);
            case Attempt.Blocked(var until) -> {
                sessions.close(request);
                yield Problem.blocked(until);
            }
            case Attempt.Closed closed -> Problem.of("CLOSED");
            case Attempt.Accepted accepted -> throw new IllegalStateException("Cet essai est accepté");
            case Attempt.Entered entered -> throw new IllegalStateException("Cet essai est accepté");
        });
    }

    private static Step step() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null) {
            return Step.SIGNED_OUT;
        }
        var authorities = authentication.getAuthorities();
        if (Factors.has(authorities, Factors.CODE)) {
            return Step.SIGNED_IN;
        }
        if (Factors.has(authorities, Factors.PASSWORD)) {
            return Step.CODE;
        }
        return Factors.has(authorities, Factors.ACCESS_LINK) ? Step.ACCESS_LINK : Step.SIGNED_OUT;
    }
}

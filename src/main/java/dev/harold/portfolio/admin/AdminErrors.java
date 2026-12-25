package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.ChangedElsewhereException;
import dev.harold.portfolio.core.MissingTextsException;
import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.media.RefusedFileException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.NoSuchElementException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Réponses aux demandes refusées : une phrase courte pour l'écran, jamais de détail technique. */
@RestControllerAdvice(basePackageClasses = AdminErrors.class)
class AdminErrors implements AuthenticationEntryPoint, AccessDeniedHandler {

    @ExceptionHandler
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    Problem refused(ProblemException exception) {
        return exception.problem();
    }

    /** Le fichier envoyé n'est pas accepté. */
    @ExceptionHandler
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    Problem refused(RefusedFileException exception) {
        return Problem.refusedFile(exception.reason().name(), exception.count());
    }

    /** R-06 : une langue ou un champ manque. */
    @ExceptionHandler
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    Problem refused(MissingTextsException exception) {
        return Problem.incomplete(exception.missing());
    }

    /** Une règle du site s'y oppose. */
    @ExceptionHandler
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    Problem refused(RefusedChangeException exception) {
        return Problem.refusedChange(exception.reason().name(), exception.uses());
    }

    @ExceptionHandler
    @ResponseStatus(HttpStatus.CONFLICT)
    Problem refused(ChangedElsewhereException exception) {
        return Problem.changedElsewhere(exception.changedAt());
    }

    /** Le contenu demandé n'existe pas, ou plus. */
    @ExceptionHandler(NoSuchElementException.class)
    ResponseEntity<Problem> missing() {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Problem.of("GONE"));
    }

    /** Aucune session. */
    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response, AuthenticationException exception) throws IOException {
        refuseWithoutSession(request, response);
    }

    /** Une session, mais il manque une preuve ou le jeton. */
    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response, AccessDeniedException exception) throws IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (exception instanceof CsrfException) {
            write(response, HttpStatus.FORBIDDEN, "TOKEN");
        } else if (authentication != null && Factors.has(authentication.getAuthorities(), Factors.CODE)) {
            if (isAction(request)) {
                write(response, HttpStatus.FORBIDDEN, "CONFIRMATION");
            } else {
                response.sendError(HttpStatus.NOT_FOUND.value());
            }
        } else {
            refuseWithoutSession(request, response);
        }
    }

    private static void refuseWithoutSession(HttpServletRequest request, HttpServletResponse response) throws IOException {
        if (isAction(request)) {
            write(response, HttpStatus.UNAUTHORIZED, "SESSION");
        } else if (AdminPageController.isSection(request.getRequestURI())) {
            response.sendRedirect(AdminPageController.SIGN_IN);
        } else {
            response.sendError(HttpStatus.NOT_FOUND.value());
        }
    }

    static boolean isAction(HttpServletRequest request) {
        return request.getRequestURI().startsWith("/api/");
    }

    /** Ces noms sont fixes : aucun texte reçu n'entre dans la réponse. */
    static void write(HttpServletResponse response, HttpStatus status, String problem) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write("{\"problem\":\"" + problem + "\"}");
    }
}

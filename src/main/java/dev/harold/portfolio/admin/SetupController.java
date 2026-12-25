package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.AccessLinks;
import dev.harold.portfolio.core.access.AccessSecrets;
import dev.harold.portfolio.core.access.AccessSecrets.HashedPassword;
import dev.harold.portfolio.core.access.AppKey;
import dev.harold.portfolio.core.access.BackupCodes;
import dev.harold.portfolio.core.access.PasswordProblem;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.OptionalLong;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** SEC-06 : les trois écrans du lien. Rien ne change dans la base avant le dernier : un lien abandonné laisse les anciens accès en place. */
@RestController
@RequestMapping("/api/setup")
class SetupController {

    private static final Pattern EMAIL = Pattern.compile("[^\\s@<>,;:\"()\\[\\]\\\\]+@[^\\s@<>,;:\"()\\[\\]\\\\]+\\.[^\\s@<>,;:\"()\\[\\]\\\\]+");
    private static final int LONGEST_EMAIL = 254;

    record PasswordForm(String email, String password) {
    }

    record CodeForm(String code) {
    }

    record CodesView(List<String> codes) {
    }

    /** Ce qui est choisi, gardé dans la session. Le mot de passe y est déjà haché. */
    private record Draft(String email, HashedPassword password, AppKey key, Long codeStep, BackupCodes codes) {
    }

    private final AccessSecrets secrets;
    private final AccessLinks links;
    private final AdminSessions sessions;

    SetupController(AccessSecrets secrets, AccessLinks links, AdminSessions sessions) {
        this.secrets = secrets;
        this.links = links;
        this.sessions = sessions;
    }

    @PostMapping("/password")
    PhoneView password(@RequestBody PasswordForm form, HttpSession session) {
        String email = form.email() == null ? "" : form.email().strip();
        if (email.length() > LONGEST_EMAIL || !EMAIL.matcher(email).matches()) {
            throw new ProblemException(Problem.of("EMAIL_INCOMPLETE"));
        }
        HashedPassword password = accept(form.password(), secrets);
        AppKey key = AppKey.create();
        session.setAttribute(AdminSessions.DRAFT, new Draft(email, password, key, null, null));
        return PhoneView.of(key, email);
    }

    @PostMapping("/phone")
    CodesView phone(@RequestBody CodeForm form, HttpSession session) {
        Draft draft = draft(session);
        long codeStep = checkFirstCode(draft.key(), form.code(), secrets);
        BackupCodes codes = secrets.newBackupCodes();
        session.setAttribute(AdminSessions.DRAFT, new Draft(draft.email(), draft.password(), draft.key(), codeStep, codes));
        return new CodesView(codes.readable());
    }

    @PostMapping("/finish")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void finish(HttpServletRequest request) {
        Draft draft = draft(request.getSession());
        if (draft.codes() == null) {
            throw new ProblemException(Problem.of("MISSING"));
        }
        links.restore(draft.email(), draft.password(), draft.key(), draft.codeStep(), draft.codes(), RequestVisitor.of(request));
        // Harold se connecte ensuite, pour vérifier que tout marche.
        sessions.close(request);
    }

    private static Draft draft(HttpSession session) {
        if (session.getAttribute(AdminSessions.DRAFT) instanceof Draft draft) {
            return draft;
        }
        throw new ProblemException(Problem.of("MISSING"));
    }

    /** SEC-01 */
    static HashedPassword accept(String password, AccessSecrets secrets) {
        String text = password == null ? "" : password;
        secrets.problemWith(text).ifPresent(problem -> {
            throw new ProblemException(switch (problem) {
                case PasswordProblem.TooShort(int missing) -> Problem.tooShort(missing);
                case PasswordProblem.Stolen() -> Problem.of("STOLEN");
            });
        });
        return secrets.hash(text);
    }

    static long checkFirstCode(AppKey key, String code, AccessSecrets secrets) {
        OptionalLong step = secrets.checkFirstCode(key, code == null ? "" : code);
        return step.orElseThrow(() -> new ProblemException(Problem.of("WRONG_CODE")));
    }
}

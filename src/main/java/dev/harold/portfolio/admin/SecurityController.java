package dev.harold.portfolio.admin;

import dev.harold.portfolio.admin.Factors.Action;
import dev.harold.portfolio.admin.SetupController.CodeForm;
import dev.harold.portfolio.admin.SetupController.CodesView;
import dev.harold.portfolio.core.access.AccessSecrets;
import dev.harold.portfolio.core.access.AccessSecrets.HashedPassword;
import dev.harold.portfolio.core.access.AppKey;
import dev.harold.portfolio.core.access.Attempt;
import dev.harold.portfolio.core.access.BackupCodes;
import dev.harold.portfolio.core.access.SecuritySettings;
import dev.harold.portfolio.core.access.SignIn;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Réglages, groupe Sécurité. AdminSecurity exige une confirmation récente avant chaque changement (SEC-05). */
@RestController
@RequestMapping("/api/security")
class SecurityController {

    record StatusView(Instant passwordChangedAt, Instant phoneLinkedAt, int backupCodesLeft, int backupCodesTotal) {
    }

    record ConfirmationForm(Action action, String password, String code, String backupCode) {
    }

    record PasswordForm(String password) {
    }

    private record PhoneDraft(AppKey key) {
    }

    private final SignIn signIn;
    private final SecuritySettings settings;
    private final AccessSecrets secrets;
    private final AdminSessions sessions;

    SecurityController(SignIn signIn, SecuritySettings settings, AccessSecrets secrets, AdminSessions sessions) {
        this.signIn = signIn;
        this.settings = settings;
        this.secrets = secrets;
        this.sessions = sessions;
    }

    @GetMapping
    StatusView status() {
        SecuritySettings.Status status = settings.status();
        return new StatusView(status.passwordChangedAt(), status.appLinkedAt(), status.backupCodesLeft(), BackupCodes.COUNT);
    }

    @PostMapping("/confirmation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void confirm(@RequestBody ConfirmationForm form, HttpServletRequest request, HttpServletResponse response) {
        if (form.action() == null || !StringUtils.hasLength(form.password())) {
            throw new ProblemException(Problem.of("MISSING"));
        }
        var factor = new SecondFactorForm(form.code(), form.backupCode()).toFactor();
        Attempt attempt = signIn.confirm(form.password(), factor, RequestVisitor.of(request));
        switch (attempt) {
            case Attempt.Accepted accepted -> sessions.confirm(form.action(), request, response);
            default -> throw SessionController.refusal(attempt, request, sessions);
        }
    }

    /** SEC-04 : toutes les sessions se ferment, celle-ci comprise. */
    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void password(@RequestBody PasswordForm form, HttpServletRequest request, HttpServletResponse response) {
        HashedPassword password = SetupController.accept(form.password(), secrets);
        sessions.useConfirmation(Action.PASSWORD, request, response);
        settings.changePassword(password, RequestVisitor.of(request));
        sessions.close(request);
    }

    /** Prépare la clé d'un autre téléphone. L'ancien sert encore, jusqu'au premier code du nouveau. */
    @PostMapping("/phone")
    PhoneView phone(HttpSession session) {
        AppKey key = AppKey.create();
        session.setAttribute(AdminSessions.DRAFT, new PhoneDraft(key));
        return PhoneView.of(key, settings.status().email());
    }

    @PostMapping("/phone/link")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void linkPhone(@RequestBody CodeForm form, HttpServletRequest request, HttpServletResponse response) {
        if (!(request.getSession().getAttribute(AdminSessions.DRAFT) instanceof PhoneDraft(AppKey key))) {
            throw new ProblemException(Problem.of("MISSING"));
        }
        long codeStep = SetupController.checkFirstCode(key, form.code(), secrets);
        sessions.useConfirmation(Action.PHONE, request, response);
        settings.linkPhone(key, codeStep, RequestVisitor.of(request));
    }

    @PostMapping("/backup-codes")
    CodesView backupCodes(HttpServletRequest request, HttpServletResponse response) {
        sessions.useConfirmation(Action.BACKUP_CODES, request, response);
        BackupCodes codes = secrets.newBackupCodes();
        settings.replaceBackupCodes(codes, RequestVisitor.of(request));
        return new CodesView(codes.readable());
    }
}

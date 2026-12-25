package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.SecondFactor;
import org.springframework.util.StringUtils;

/** Un code de l'application, ou un code de secours à sa place. */
record SecondFactorForm(String code, String backupCode) {

    SecondFactor toFactor() {
        if (StringUtils.hasText(backupCode)) {
            return new SecondFactor.BackupCode(backupCode);
        }
        if (StringUtils.hasText(code)) {
            return new SecondFactor.AppCode(code);
        }
        throw new ProblemException(Problem.of("MISSING"));
    }
}

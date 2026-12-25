package dev.harold.portfolio.admin;

import java.time.Clock;
import java.time.Duration;
import java.util.Collection;
import org.springframework.security.authorization.AllRequiredFactorsAuthorizationManager;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.FactorGrantedAuthority;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;

/** Les preuves données dans une session. Spring Security les exige avant chaque action. */
final class Factors {

    static final String PASSWORD = FactorGrantedAuthority.PASSWORD_AUTHORITY;
    static final String CODE = "FACTOR_CODE";
    /** Donnée par le lien du serveur (SEC-06). Elle n'ouvre que les trois écrans de réglage. */
    static final String ACCESS_LINK = "FACTOR_ACCESS_LINK";

    /** SEC-05 : une confirmation vaut pour une seule action, pendant 10 minutes. */
    static final Duration CONFIRMATION_VALID_FOR = Duration.ofMinutes(10);

    enum Action {
        PASSWORD, PHONE, BACKUP_CODES;

        String authority() {
            return "FACTOR_CONFIRMED_" + name();
        }
    }

    private Factors() {
    }

    /** A-02 : le mot de passe et un code. */
    static AllRequiredFactorsAuthorizationManager<RequestAuthorizationContext> signedIn() {
        return AllRequiredFactorsAuthorizationManager.<RequestAuthorizationContext>builder()
                .requireFactor(factor -> factor.authority(PASSWORD))
                .requireFactor(factor -> factor.authority(CODE))
                .build();
    }

    static AllRequiredFactorsAuthorizationManager<RequestAuthorizationContext> confirmed(Action action, Clock clock) {
        var manager = AllRequiredFactorsAuthorizationManager.<RequestAuthorizationContext>builder()
                .requireFactor(factor -> factor.authority(PASSWORD))
                .requireFactor(factor -> factor.authority(CODE))
                .requireFactor(factor -> factor.authority(action.authority()).validDuration(CONFIRMATION_VALID_FOR))
                .build();
        manager.setClock(clock);
        return manager;
    }

    static boolean has(Collection<? extends GrantedAuthority> authorities, String authority) {
        return authorities.stream().anyMatch(granted -> authority.equals(granted.getAuthority()));
    }
}

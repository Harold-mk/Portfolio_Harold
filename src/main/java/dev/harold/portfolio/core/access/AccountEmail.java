package dev.harold.portfolio.core.access;

import java.util.Optional;
import org.springframework.stereotype.Component;

/** L'adresse du compte d'administration : c'est là qu'arrivent les alertes. */
@Component
public class AccountEmail {

    private final Administrators administrators;

    AccountEmail(Administrators administrators) {
        this.administrators = administrators;
    }

    /** @return rien tant que le premier accès n'a pas été créé */
    public Optional<String> find() {
        return administrators.find().map(Administrator::email);
    }
}

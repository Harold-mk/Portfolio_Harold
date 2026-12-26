package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.AccessClosure;
import java.io.PrintStream;
import org.springframework.stereotype.Component;

/** SEC-32 : la première chose à faire si quelqu'un est entré, ou pourrait entrer. */
@Component
public class CloseAdministrationCommand {

    public static final String NAME = "close-administration";

    private final AccessClosure closure;

    CloseAdministrationCommand(AccessClosure closure) {
        this.closure = closure;
    }

    public void run(PrintStream output) {
        closure.close();
        output.println("L'administration est fermée : les sessions sont coupées et personne ne peut plus se connecter. Le site public reste ouvert.");
        output.println("Pour la rouvrir, avec un nouveau mot de passe et un nouveau téléphone : " + AccessLinkCommand.NAME);
    }
}

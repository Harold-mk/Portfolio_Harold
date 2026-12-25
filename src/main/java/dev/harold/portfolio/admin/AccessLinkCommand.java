package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.AccessLinks;
import java.io.PrintStream;
import org.springframework.stereotype.Component;

/** SEC-06 : ce qu'affiche la commande du serveur, pour le premier accès et pour un accès perdu. */
@Component
public class AccessLinkCommand {

    public static final String NAME = "access-link";

    private final AccessLinks links;
    private final AdminProperties properties;

    AccessLinkCommand(AccessLinks links, AdminProperties properties) {
        this.links = links;
        this.properties = properties;
    }

    public void run(PrintStream output) {
        output.println("Ouvrez ce lien dans les " + AccessLinks.VALID_FOR.toMinutes() + " minutes. Il ne sert qu'une fois :");
        output.println(properties.accessLink(links.create()));
    }
}

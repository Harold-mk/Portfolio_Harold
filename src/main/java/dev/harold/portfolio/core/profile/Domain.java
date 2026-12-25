package dev.harold.portfolio.core.profile;

import dev.harold.portfolio.core.Text;
import java.util.UUID;

/**
 * Un domaine de compétences.
 *
 * @param formula une courte formule, ou rien. L'accueil l'écrit à la main devant son nom
 */
public record Domain(UUID id, Text name, String formula) {

    public Domain {
        name = name == null ? Text.EMPTY : new Text(name.fr().strip(), name.en().strip());
        formula = formula == null ? "" : formula.strip();
    }
}

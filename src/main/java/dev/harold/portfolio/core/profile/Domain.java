package dev.harold.portfolio.core.profile;

import dev.harold.portfolio.core.Text;
import java.util.UUID;

/** Un domaine de compétences. */
public record Domain(UUID id, Text name) {

    public Domain {
        name = name == null ? Text.EMPTY : name;
    }
}

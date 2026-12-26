package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.Text;
import java.util.UUID;

/** Un objet du formulaire (R-02). @param other « Autre » : il demande une précision, et reste le dernier */
public record MessageSubject(UUID id, Text name, boolean other) {

    public MessageSubject {
        name = name == null ? Text.EMPTY : name;
    }
}

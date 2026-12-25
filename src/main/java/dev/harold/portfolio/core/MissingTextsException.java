package dev.harold.portfolio.core;

import java.util.List;

/** La mise en ligne est refusée : la liste dit ce qui manque, dans l'ordre de la page. */
public class MissingTextsException extends RuntimeException {

    private final transient List<MissingText> missing;

    public MissingTextsException(List<MissingText> missing) {
        super("Contenu incomplet", null, false, false);
        this.missing = List.copyOf(missing);
    }

    public List<MissingText> missing() {
        return missing;
    }
}

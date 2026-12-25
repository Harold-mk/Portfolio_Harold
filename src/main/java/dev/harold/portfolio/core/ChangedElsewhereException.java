package dev.harold.portfolio.core;

import java.time.Instant;

/** Un autre appareil a enregistré ce contenu entre-temps : rien n'est écrasé. */
public class ChangedElsewhereException extends RuntimeException {

    private final Instant changedAt;

    public ChangedElsewhereException(Instant changedAt) {
        super("Contenu modifié ailleurs", null, false, false);
        this.changedAt = changedAt;
    }

    public Instant changedAt() {
        return changedAt;
    }
}

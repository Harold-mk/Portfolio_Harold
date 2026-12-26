package dev.harold.portfolio.core;

import java.util.List;

/** Un changement que les règles du site refusent. Rien n'est enregistré. */
public class RefusedChangeException extends RuntimeException {

    /** L'écran en fait une phrase. */
    public enum Reason {
        /** V-12 : une catégorie retirée est la seule de ces projets. */
        ONLY_CATEGORY,
        /** V-12 : une étiquette retirée est la seule de ces articles. */
        ONLY_TAG,
        /** Un domaine retiré contient encore ces compétences. */
        DOMAIN_IN_USE,
        /** Q-05 : cette page a déjà la même description pour Google. */
        SAME_DESCRIPTION,
        END_BEFORE_START,
        NOT_AN_EMAIL,
        NOT_A_LINK,
        /** R-02 : le formulaire garde entre trois et six objets, « Autre » compris. */
        TOO_FEW_SUBJECTS,
        TOO_MANY_SUBJECTS
    }

    private final Reason reason;
    private final transient List<String> uses;

    public RefusedChangeException(Reason reason) {
        this(reason, List.of());
    }

    /** @param uses les contenus concernés, par leur nom */
    public RefusedChangeException(Reason reason, List<String> uses) {
        super(reason.name(), null, false, false);
        this.reason = reason;
        this.uses = List.copyOf(uses);
    }

    public Reason reason() {
        return reason;
    }

    public List<String> uses() {
        return uses;
    }
}

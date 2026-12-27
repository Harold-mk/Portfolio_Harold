package dev.harold.portfolio.core.access;

import java.time.Instant;
import java.util.UUID;

/** Le résultat d'un essai de connexion ou de confirmation. */
public sealed interface Attempt {

    /**
     * Le mot de passe est juste, ou la confirmation est acceptée.
     *
     * @param sessionStamp valeur du compte à cet instant : la session se ferme quand elle change (SEC-04)
     */
    record Accepted(UUID sessionStamp) implements Attempt {
    }

    /** Le mot de passe puis le code sont justes. @param deviceToken cookie qui fera reconnaître l'appareil */
    record Entered(UUID sessionStamp, String deviceToken) implements Attempt {
    }

    record Refused(Reason reason, int remaining) implements Attempt {
    }

    record Blocked(Instant until) implements Attempt {
    }

    /** SEC-32 : l'administration est fermée, même à un mot de passe juste. */
    record Closed() implements Attempt {
    }

    enum Reason {
        /** L'e-mail ou le mot de passe : la réponse ne dit pas lequel. */
        CREDENTIALS,
        /** Le mot de passe, dans une session déjà ouverte. */
        PASSWORD,
        WRONG_CODE,
        USED_CODE
    }
}

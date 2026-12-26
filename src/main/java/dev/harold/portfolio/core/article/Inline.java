package dev.harold.portfolio.core.article;

import java.util.List;

/**
 * Un morceau de phrase d'un article. Il n'en existe pas d'autre sorte : le site écrit lui-même chaque balise (SEC-07).
 */
public sealed interface Inline {

    record Text(String text) implements Inline {
    }

    record Format(Style style, List<Inline> inside) implements Inline {
    }

    enum Style { STRONG, EMPHASIS, MARK }

    /** @param address en « https:// », ou une page de ce site */
    record Link(String address, List<Inline> inside) implements Inline {
    }

    /** Un mot expliqué. @param word le mot tel que la note le répète */
    record Definition(String word, String note, List<Inline> inside) implements Inline {
    }

    /**
     * Une formule dans la phrase.
     *
     * @param latex  ce que Harold a écrit
     * @param mathml ce que le navigateur dessine, déjà nettoyé
     */
    record Formula(String latex, String mathml) implements Inline {
    }
}

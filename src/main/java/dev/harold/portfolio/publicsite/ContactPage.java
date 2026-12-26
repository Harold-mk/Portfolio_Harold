package dev.harold.portfolio.publicsite;

import java.util.List;
import java.util.UUID;

/**
 * La page Contact dans une langue (U-07).
 *
 * @param email    l'adresse affichée. Vide, elle ne laisse pas de ligne, comme les deux suivantes
 * @param longest  la plus longue ligne, la plus longue adresse et le plus long message que le site accepte
 */
public record ContactPage(Words title, Words phrase, List<Choice> subjects, String email, String linkedin, String github, boolean hasCv, Longest longest) {

    /** Un objet. @param other il demande une précision */
    public record Choice(UUID id, String name, boolean other) {
    }

    public record Longest(int line, int email, int message) {
    }

    /** Sans aucune coordonnée, « Me joindre autrement » n'a plus rien à dire. */
    public boolean hasOtherWays() {
        return !email.isEmpty() || !linkedin.isEmpty() || !github.isEmpty() || hasCv;
    }
}

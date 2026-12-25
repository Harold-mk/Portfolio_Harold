package dev.harold.portfolio.admin;

/** Un texte reçu d'un écran : il existe toujours, et sa longueur est limitée. */
final class Texts {

    private static final int LONGEST = 20_000;
    private static final int LONGEST_CONTENT = 200_000;

    private Texts() {
    }

    static String of(String text) {
        return check(text == null ? "" : text, LONGEST);
    }

    /** Tous les champs d'un contenu réunis. */
    static String whole(String content) {
        return check(content, LONGEST_CONTENT);
    }

    private static String check(String text, int longest) {
        if (text.length() > longest) {
            throw new ProblemException(Problem.of("TOO_LONG"));
        }
        return text;
    }
}

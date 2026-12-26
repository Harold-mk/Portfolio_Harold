package dev.harold.portfolio.core.message;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Ce qu'un visiteur a écrit dans le formulaire (R-02), nettoyé. Rien n'est coupé : un texte trop long se dit.
 *
 * @param subject l'identifiant de l'objet choisi
 * @param other   la précision de l'objet « Autre »
 */
public record ContactForm(String name, String email, String company, String subject, String other, String message) {

    public enum Field { NAME, EMAIL, COMPANY, SUBJECT, OTHER, MESSAGE }

    public enum Problem { MISSING, NO_AT, INCOMPLETE, TOO_LONG }

    /** @param length le nombre de signes d'un champ trop long */
    public record Fault(Field field, Problem problem, int length) {
    }

    public static final int LONGEST_LINE = 80;
    /** La plus longue adresse qu'une messagerie accepte. */
    public static final int LONGEST_EMAIL = 254;
    public static final int LONGEST_MESSAGE = 5_000;

    /** Une seule adresse, comme un navigateur la vérifie, avec un point dans le domaine. */
    private static final Pattern EMAIL = Pattern.compile(
            "[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\\.[A-Za-z][A-Za-z0-9-]*[A-Za-z0-9]");
    private static final Pattern BLANKS = Pattern.compile("[\\p{Z}\\p{Cc}]+");
    /** Signes invisibles qui changent le sens d'écriture : ils feraient lire autre chose que ce qui est écrit. */
    private static final Pattern DIRECTIONS = Pattern.compile("[\\u202A-\\u202E\\u2066-\\u2069]+");
    /** Tous les signes de commande, sauf le retour à la ligne et la tabulation. */
    private static final Pattern CONTROLS = Pattern.compile("[\\p{Cc}&&[^\\n\\t]]+");

    public ContactForm {
        name = line(name);
        email = line(email);
        company = line(company);
        subject = line(subject);
        other = line(other);
        message = text(message);
    }

    /** Ce qui empêche l'envoi, dans l'ordre du formulaire. @param chosen l'objet choisi, ou rien */
    List<Fault> faults(MessageSubject chosen) {
        var faults = new ArrayList<Fault>();
        checkLine(faults, Field.NAME, name, true);
        checkEmail(faults);
        checkLine(faults, Field.COMPANY, company, false);
        if (chosen == null) {
            faults.add(new Fault(Field.SUBJECT, Problem.MISSING, 0));
        } else if (chosen.other()) {
            checkLine(faults, Field.OTHER, other, true);
        }
        check(faults, Field.MESSAGE, message, true, LONGEST_MESSAGE);
        return faults;
    }

    private void checkEmail(List<Fault> faults) {
        int length = length(email);
        if (email.isEmpty()) {
            faults.add(new Fault(Field.EMAIL, Problem.MISSING, 0));
        } else if (length > LONGEST_EMAIL) {
            faults.add(new Fault(Field.EMAIL, Problem.TOO_LONG, length));
        } else if (email.indexOf('@') < 0) {
            faults.add(new Fault(Field.EMAIL, Problem.NO_AT, 0));
        } else if (!EMAIL.matcher(email).matches()) {
            faults.add(new Fault(Field.EMAIL, Problem.INCOMPLETE, 0));
        }
    }

    private static void checkLine(List<Fault> faults, Field field, String written, boolean required) {
        check(faults, field, written, required, LONGEST_LINE);
    }

    private static void check(List<Fault> faults, Field field, String written, boolean required, int longest) {
        int length = length(written);
        if (required && length == 0) {
            faults.add(new Fault(field, Problem.MISSING, 0));
        } else if (length > longest) {
            faults.add(new Fault(field, Problem.TOO_LONG, length));
        }
    }

    /** Un émoji compte pour un signe, comme dans la base et dans la page. */
    private static int length(String text) {
        return text.codePointCount(0, text.length());
    }

    private static String line(String written) {
        return written == null ? "" : trim(BLANKS.matcher(DIRECTIONS.matcher(written).replaceAll("")).replaceAll(" "));
    }

    private static String text(String written) {
        // Un navigateur envoie deux signes à chaque retour à la ligne, et n'en compte qu'un.
        return written == null ? "" : trim(CONTROLS.matcher(DIRECTIONS.matcher(written.replace("\r\n", "\n").replace('\r', '\n')).replaceAll("")).replaceAll(""));
    }

    /** Signe par signe : une expression régulière mettrait des minutes sur un très long texte fait de blancs. */
    private static String trim(String text) {
        int start = 0;
        int end = text.length();
        while (start < end && isBlank(text.charAt(start))) {
            start++;
        }
        while (end > start && isBlank(text.charAt(end - 1))) {
            end--;
        }
        return text.substring(start, end);
    }

    private static boolean isBlank(char sign) {
        return Character.isWhitespace(sign) || Character.isSpaceChar(sign) || sign == '\u200B' || sign == '\uFEFF';
    }
}

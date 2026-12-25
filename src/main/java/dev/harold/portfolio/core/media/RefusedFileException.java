package dev.harold.portfolio.core.media;

/** Un fichier refusé. La raison nomme le problème, et le nombre complète la phrase. */
public class RefusedFileException extends Exception {

    public enum Reason {
        /** Plus de 10 Mo. Le nombre donne son poids en octets, s'il est connu. */
        TOO_HEAVY,
        /** Plus de 40 millions de pixels. Le nombre en donne le compte. */
        TOO_MANY_PIXELS,
        /** Ce n'est ni un JPG, ni un PNG, ni un WebP. */
        NOT_AN_IMAGE,
        /** Le début est celui d'une image, mais la suite est illisible. */
        BROKEN_IMAGE,
        NOT_A_PDF,
        /** Un PDF protégé par un mot de passe ne peut pas être examiné. */
        LOCKED_PDF,
        PDF_WITH_SCRIPT,
        PDF_WITH_FILE
    }

    private final Reason reason;
    private final Long count;

    RefusedFileException(Reason reason) {
        this(reason, null);
    }

    RefusedFileException(Reason reason, Long count) {
        super(reason.name(), null, false, false);
        this.reason = reason;
        this.count = count;
    }

    public Reason reason() {
        return reason;
    }

    public Long count() {
        return count;
    }
}

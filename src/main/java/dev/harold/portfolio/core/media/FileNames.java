package dev.harold.portfolio.core.media;

import java.util.Locale;
import java.util.Set;

/** Le nom d'origine d'un fichier, sans dossier ni signe invisible. Il s'affiche dans l'administration, et rien d'autre. */
final class FileNames {

    static final Set<String> IMAGES = Set.of("jpg", "jpeg", "png", "webp");
    static final Set<String> PDF = Set.of("pdf");
    private static final int LONGEST = 120;

    private FileNames() {
    }

    /** SEC-14 : le nom annonce l'un de ces formats. Le contenu est contrôlé à part. */
    static boolean announces(String name, Set<String> formats) {
        String shown = clean(name);
        int dot = shown.lastIndexOf('.');
        return dot > 0 && formats.contains(shown.substring(dot + 1).toLowerCase(Locale.ROOT));
    }

    static String clean(String name) {
        String last = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        String visible = last.replaceAll("\\p{C}", "").strip();
        if (visible.isEmpty()) {
            return "sans nom";
        }
        // La fin est gardée : elle porte le format.
        return visible.length() <= LONGEST ? visible : visible.substring(0, LONGEST - 12) + "…" + visible.substring(visible.length() - 11);
    }
}

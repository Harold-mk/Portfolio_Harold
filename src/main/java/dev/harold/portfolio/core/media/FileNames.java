package dev.harold.portfolio.core.media;

/** Le nom d'origine d'un fichier, sans dossier ni signe invisible. Il s'affiche dans l'administration, et rien d'autre. */
final class FileNames {

    private static final int LONGEST = 120;

    private FileNames() {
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

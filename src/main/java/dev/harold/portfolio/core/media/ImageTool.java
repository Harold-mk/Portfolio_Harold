package dev.harold.portfolio.core.media;

import java.nio.file.Path;

/** L'outil qui lit et réécrit les images. Les tests des règles s'en passent, ceux du navigateur utilisent le vrai. */
interface ImageTool {

    record Size(int width, int height) {

        long pixels() {
            return (long) width * height;
        }
    }

    /** Lit la taille annoncée au début du fichier, sans ouvrir l'image. */
    Size measure(Path source, ImageKind kind) throws BrokenImageException;

    /**
     * SEC-15 : refait l'image en WebP, dans le bon sens et sans aucune information cachée. Elle n'est jamais agrandie.
     *
     * @return la taille de la nouvelle image
     */
    Size rewrite(Path source, Path target, int width, int height) throws BrokenImageException;

    /** Coupe une image du site autour de son centre, à cette taille exacte, dans un PNG que Java sait lire. */
    void cut(Path source, Path target, int width, int height) throws BrokenImageException;

    class BrokenImageException extends Exception {

        BrokenImageException(Throwable cause) {
            super(cause);
        }
    }
}

package dev.harold.portfolio.core.access;

/** La clé du site, lue dans son fichier. Elle ne s'écrit ni dans la base, ni dans le journal du serveur. */
record AccessKey(byte[] bytes) {

    @Override
    public String toString() {
        return "AccessKey";
    }
}

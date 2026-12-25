package dev.harold.portfolio.core;

import java.net.URI;

/** Les adresses écrites par Harold. */
public final class Links {

    private Links() {
    }

    /** Une autre forme d'adresse peut cacher un script. */
    public static boolean isSafe(String link) {
        try {
            URI address = URI.create(link.strip());
            return "https".equals(address.getScheme()) && address.getHost() != null && address.getUserInfo() == null;
        } catch (IllegalArgumentException unreadable) {
            return false;
        }
    }
}

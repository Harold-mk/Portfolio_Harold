package dev.harold.portfolio.core.access;

import java.time.Duration;

/**
 * Qui demande à entrer.
 *
 * @param deviceToken cookie de l'appareil, ou null
 * @param deviceName  par exemple « Firefox sous Windows »
 */
public record Visitor(String deviceToken, String deviceName) {

    /** SEC-03 : un appareil reste reconnu 90 jours après sa dernière connexion. */
    public static final Duration RECOGNIZED_FOR = Duration.ofDays(90);

    @Override
    public String toString() {
        return deviceName;
    }
}

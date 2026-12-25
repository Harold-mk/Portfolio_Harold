package dev.harold.portfolio.core.access;

import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.stream.IntStream;
import java.util.stream.Stream;

/**
 * Dix codes de secours, de la forme K7QM-4RXD (A-02).
 *
 * @param readable les codes, montrés une seule fois
 * @param hashes   ce que la base en garde (SEC-02)
 */
public record BackupCodes(List<String> readable, List<String> hashes) {

    public static final int COUNT = 10;

    // Sans I, O, 0 ni 1, qui se confondent à la lecture.
    private static final String SIGNS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final SecureRandom RANDOM = new SecureRandom();

    static List<String> draw() {
        return Stream.generate(BackupCodes::drawOne).distinct().limit(COUNT).toList();
    }

    private static String drawOne() {
        var code = new StringBuilder();
        IntStream.range(0, 8).forEach(index -> code.append(index == 4 ? "-" : "").append(SIGNS.charAt(RANDOM.nextInt(SIGNS.length()))));
        return code.toString();
    }

    /** Le tiret, les espaces et les minuscules ne comptent pas. */
    static String normalize(String code) {
        return code.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
    }

    @Override
    public String toString() {
        return "BackupCodes";
    }
}

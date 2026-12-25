package dev.harold.portfolio.publicsite;

import java.util.regex.Pattern;

/** Les signes d'imprimerie : un « ? » ne passe jamais seul à la ligne suivante, et l'apostrophe est la bonne. */
final class Typography {

    private static final Pattern BEFORE_SIGN = Pattern.compile("[ \\u00a0](?=[:;?!»%€](?:[\\s.,)\\u00a0]|$))");
    private static final Pattern IN_NUMBER = Pattern.compile("(?<=\\d) (?=\\d{3}(?!\\d))");

    private Typography() {
    }

    static String english(String text) {
        return text.replace('\'', '’');
    }

    static String french(String text) {
        String signs = BEFORE_SIGN.matcher(text.replace('\'', '’').replace("« ", "«\u00a0")).replaceAll("\u00a0");
        return IN_NUMBER.matcher(signs).replaceAll("\u00a0");
    }
}

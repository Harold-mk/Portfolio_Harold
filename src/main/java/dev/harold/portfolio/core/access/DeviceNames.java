package dev.harold.portfolio.core.access;

import java.util.LinkedHashMap;
import java.util.Map;

/** Traduit ce que le navigateur dit de lui-même en un nom court. Rien de ce qu'il envoie n'est recopié. */
public final class DeviceNames {

    // L'ordre compte : Edge et Opera se présentent aussi comme Chrome, et Chrome comme Safari.
    private static final Map<String, String> BROWSERS = ordered(
            "Edg", "Edge", "OPR/", "Opera", "SamsungBrowser", "Samsung Internet", "Firefox", "Firefox", "FxiOS", "Firefox",
            "CriOS", "Chrome", "Chrome", "Chrome", "Safari", "Safari");
    private static final Map<String, String> SYSTEMS = ordered(
            "iPhone", "iPhone", "iPad", "iPad", "Android", "Android", "Windows", "Windows", "Mac OS X", "macOS", "CrOS", "ChromeOS", "Linux", "Linux");

    private DeviceNames() {
    }

    public static String of(String userAgent) {
        String text = userAgent == null ? "" : userAgent;
        return find(BROWSERS, text, "un navigateur inconnu") + " sous " + find(SYSTEMS, text, "un système inconnu");
    }

    private static String find(Map<String, String> names, String text, String otherwise) {
        return names.entrySet().stream().filter(name -> text.contains(name.getKey())).map(Map.Entry::getValue).findFirst().orElse(otherwise);
    }

    private static Map<String, String> ordered(String... pairs) {
        var map = new LinkedHashMap<String, String>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put(pairs[i], pairs[i + 1]);
        }
        return map;
    }
}

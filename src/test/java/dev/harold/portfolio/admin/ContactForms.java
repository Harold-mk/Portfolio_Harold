package dev.harold.portfolio.admin;

import dev.harold.portfolio.admin.Browser.Answer;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Un visiteur qui ouvre la page Contact, puis envoie son formulaire. */
final class ContactForms {

    static final String JSON = "application/json";
    static final String PAGE = "text/html,application/xhtml+xml";

    private static final Pattern MARK = Pattern.compile("name=\"mark\" value=\"([^\"]+)\"");
    private static final Pattern CHOICE = Pattern.compile("<input type=\"radio\" name=\"subject\"[^>]*value=\"([^\"]+)\"[^>]*>.*?<span>([^<]+)</span>", Pattern.DOTALL);

    private ContactForms() {
    }

    static String mark(Answer page) {
        Matcher mark = MARK.matcher(page.body());
        if (!mark.find()) {
            throw new AssertionError("Cette page n'a pas de marque");
        }
        return mark.group(1);
    }

    /** Les objets de la page, par leur nom. */
    static Map<String, String> subjects(Answer page) {
        var subjects = new LinkedHashMap<String, String>();
        Matcher choice = CHOICE.matcher(page.body());
        while (choice.find()) {
            subjects.put(choice.group(2).replace('\u00a0', ' '), choice.group(1));
        }
        return subjects;
    }

    /** Un formulaire juste, prêt à partir de cette page. @param changes noms et valeurs, l'un après l'autre */
    static Map<String, String> filled(Answer page, String... changes) {
        var fields = new LinkedHashMap<String, String>();
        fields.put("name", "Camille Martin");
        fields.put("email", "camille.martin@example.com");
        fields.put("company", "Atelier Inventé");
        fields.put("subject", subjects(page).values().iterator().next());
        fields.put("other", "");
        fields.put("message", "Bonjour Harold,\r\n\r\nSeriez-vous disponible pour un échange ?");
        fields.put("site", "");
        fields.put("mark", mark(page));
        for (int i = 0; i < changes.length; i += 2) {
            fields.put(changes[i], changes[i + 1]);
        }
        return fields;
    }
}

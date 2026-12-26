package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.message.ContactDesk.Outcome;
import dev.harold.portfolio.core.message.ContactForm;
import dev.harold.portfolio.core.message.ContactForm.Fault;
import java.text.NumberFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Component;

/** Les phrases du formulaire. Un refus dit pourquoi, et donne toujours l'adresse de Harold si elle est affichée. */
@Component
class ContactPhrases {

    private final MessageSource texts;

    ContactPhrases(MessageSource texts) {
        this.texts = texts;
    }

    /** Sous le nom de chaque champ dans la page, dans l'ordre du formulaire. */
    Map<String, String> faults(List<Fault> faults, Language language) {
        var phrases = new LinkedHashMap<String, String>();
        faults.forEach(fault -> phrases.put(name(fault.field()), fault(fault, language)));
        return phrases;
    }

    /** @param email l'adresse affichée sur le site, ou un texte vide */
    String refusal(Outcome outcome, String email, Language language) {
        String write = email.isEmpty() ? "" : text("contact.or-write", language, email);
        return switch (outcome) {
            case TOO_FAST -> text("contact.too-fast", language);
            case TOO_MANY -> text("contact.too-many", language, write);
            default -> text("contact.failed", language, write);
        };
    }

    static String name(ContactForm.Field field) {
        return field.name().toLowerCase(Locale.ROOT);
    }

    private String fault(Fault fault, Language language) {
        String key = "contact.fault." + name(fault.field()) + ".";
        return switch (fault.problem()) {
            case MISSING -> text(key + "missing", language);
            case NO_AT -> text(key + "no-at", language);
            case INCOMPLETE -> text(key + "incomplete", language);
            case TOO_LONG -> {
                NumberFormat numbers = NumberFormat.getIntegerInstance(language.locale());
                int longest = switch (fault.field()) {
                    case EMAIL -> ContactForm.LONGEST_EMAIL;
                    case MESSAGE -> ContactForm.LONGEST_MESSAGE;
                    default -> ContactForm.LONGEST_LINE;
                };
                yield text(fault.field() == ContactForm.Field.MESSAGE ? "contact.message-too-long" : "contact.too-long", language,
                        numbers.format(fault.length()), numbers.format(longest));
            }
        };
    }

    private String text(String key, Language language, Object... values) {
        return texts.getMessage(key, values, language.locale());
    }
}

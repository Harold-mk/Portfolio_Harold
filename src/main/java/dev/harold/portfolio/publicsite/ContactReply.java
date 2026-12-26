package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.message.ContactForm;
import java.util.Map;

/**
 * Ce que la page répond à un envoi, avec ou sans JavaScript.
 *
 * @param mark    la marque que porte la page
 * @param written ce que le visiteur a écrit : rien ne se perd
 * @param faults  une phrase par champ à corriger, sous son nom dans la page
 * @param refusal pourquoi le message n'est pas parti, ou rien
 * @param sent    le message est arrivé, ou rien
 */
public record ContactReply(String mark, ContactForm written, Map<String, String> faults, String refusal, Postmark sent) {

    /** Le cachet de l'enveloppe. */
    public record Postmark(String day, String year) {
    }

    private static final ContactForm EMPTY = new ContactForm(null, null, null, null, null, null);

    /** La page à son ouverture. */
    static ContactReply blank(String mark) {
        return new ContactReply(mark, EMPTY, Map.of(), null, null);
    }

    public String fault(String field) {
        return faults.get(field);
    }

    /** Le premier champ à corriger, dans l'ordre du formulaire. */
    public boolean isFirstFault(String field) {
        return !faults.isEmpty() && faults.keySet().iterator().next().equals(field);
    }
}

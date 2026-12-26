package dev.harold.portfolio.publicsite;

import com.fasterxml.jackson.annotation.JsonInclude;
import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.message.ContactDesk;
import dev.harold.portfolio.core.message.ContactDesk.Answer;
import dev.harold.portfolio.core.message.ContactDesk.Outcome;
import dev.harold.portfolio.core.message.ContactDesk.Sending;
import dev.harold.portfolio.core.message.ContactForm;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.ISpringTemplateEngine;

/** Le formulaire de contact (U-07). Avec JavaScript, la réponse tient en quelques mots. Sans lui, c'est la page entière. */
@Controller
@ConditionalOnWebApplication
class ContactFormController {

    /**
     * La réponse que lit le script de la page.
     *
     * @param mark une marque neuve, si la page n'en avait pas une bonne
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Reply(boolean sent, Map<String, String> faults, String refusal, String mark, String day, String year) {
    }

    private static final Logger LOG = LoggerFactory.getLogger(ContactFormController.class);
    private static final MediaType HTML = new MediaType(MediaType.TEXT_HTML, StandardCharsets.UTF_8);

    private final ContactDesk desk;
    private final ContactPhrases phrases;
    private final PreparedPages pages;
    private final ISpringTemplateEngine templates;
    private final Clock clock;

    ContactFormController(ContactDesk desk, ContactPhrases phrases, PreparedPages pages, ISpringTemplateEngine templates, Clock clock) {
        this.desk = desk;
        this.phrases = phrases;
        this.pages = pages;
        this.templates = templates;
        this.clock = clock;
    }

    @PostMapping(path = {"/fr/contact", "/en/contact"}, consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    ResponseEntity<?> send(HttpServletRequest request) {
        Language language = request.getRequestURI().startsWith("/en") ? Language.ENGLISH : Language.FRENCH;
        // Ce qui entoure le formulaire est déjà en mémoire : la page répond même si la base est en panne.
        Context context = pages.find(SitePage.CONTACT.path(language)).orElseThrow().context().orElseThrow();
        var page = (ContactPage) context.getVariable("contact");

        var form = new ContactForm(request.getParameter("name"), request.getParameter("email"), request.getParameter("company"),
                request.getParameter("subject"), request.getParameter("other"), request.getParameter("message"));
        String mark = request.getParameter("mark");
        Answer answer = receive(new Sending(form, mark, request.getParameter("site"), request.getRemoteAddr(), language));

        ContactReply reply = reply(answer, form, desk.knows(mark) ? mark : desk.newMark(), page, language);
        var response = ResponseEntity.status(status(answer.outcome())).cacheControl(CacheControl.noStore());
        if (MediaType.APPLICATION_JSON_VALUE.equals(request.getHeader(HttpHeaders.ACCEPT))) {
            return response.contentType(MediaType.APPLICATION_JSON).body(json(reply, mark));
        }
        var filled = new Context(context.getLocale());
        context.getVariableNames().forEach(name -> filled.setVariable(name, context.getVariable(name)));
        filled.setVariable("reply", reply);
        return response.contentType(HTML).body(templates.process(SitePages.CONTACT, filled).getBytes(StandardCharsets.UTF_8));
    }

    /** V-14 : une panne se dit au visiteur, et son texte reste dans la page. */
    private Answer receive(Sending sending) {
        try {
            return desk.receive(sending);
        } catch (RuntimeException failure) {
            // Le message de l'erreur peut contenir ce que le visiteur a écrit : seul son nom va dans le journal du serveur.
            LOG.error("Un message n'a pas pu être enregistré : {}", failure.getClass().getName());
            return new Answer(Outcome.FAILED, List.of());
        }
    }

    private ContactReply reply(Answer answer, ContactForm form, String mark, ContactPage page, Language language) {
        return switch (answer.outcome()) {
            case SENT -> new ContactReply(mark, form, Map.of(), null, postmark(language));
            case INVALID -> new ContactReply(mark, form, phrases.faults(answer.faults(), language), null, null);
            case TOO_FAST, TOO_MANY, REFUSED, FAILED -> new ContactReply(mark, form, Map.of(), phrases.refusal(answer.outcome(), page.email(), language), null);
        };
    }

    private static Reply json(ContactReply reply, String mark) {
        boolean sent = reply.sent() != null;
        return new Reply(sent, reply.faults().isEmpty() ? null : reply.faults(), reply.refusal(), reply.mark().equals(mark) ? null : reply.mark(),
                sent ? reply.sent().day() : null, sent ? reply.sent().year() : null);
    }

    private static HttpStatus status(Outcome outcome) {
        return switch (outcome) {
            case SENT -> HttpStatus.OK;
            case INVALID, REFUSED, TOO_FAST -> HttpStatus.UNPROCESSABLE_CONTENT;
            case TOO_MANY -> HttpStatus.TOO_MANY_REQUESTS;
            case FAILED -> HttpStatus.SERVICE_UNAVAILABLE;
        };
    }

    /** « 26 déc » ou « Dec 26 », comme sur une vraie enveloppe. */
    private ContactReply.Postmark postmark(Language language) {
        ZonedDateTime now = clock.instant().atZone(Dates.PARIS);
        String day = DateTimeFormatter.ofPattern(language == Language.FRENCH ? "d MMM" : "MMM d", language.locale()).format(now).replace(".", "");
        return new ContactReply.Postmark(day, String.valueOf(now.getYear()));
    }
}

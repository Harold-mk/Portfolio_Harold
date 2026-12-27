package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.access.KeyedDigests;
import dev.harold.portfolio.core.message.OpeningMarks.Opening;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.Period;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reçoit les messages des visiteurs (U-07). Un refus se voit toujours : le site ne fait jamais semblant d'avoir reçu un message,
 * car une extension du navigateur peut remplir le champ piège à la place d'un recruteur.
 */
@Service
public class ContactDesk {

    /** SEC-11 : personne n'écrit un message en moins de temps. */
    static final Duration FASTEST = Duration.ofSeconds(3);
    /** Toutes les marques ont cette longueur. */
    public static final int MARK_LENGTH = OpeningMarks.LENGTH;
    public static final Period KEPT = Period.ofMonths(12);
    /** Les deux empreintes qui limitent les robots (SEC-11). La politique de confidentialité donne ces durées. */
    public static final Duration CONNECTION_KEPT = ContactLimits.CONNECTION_KEPT;
    public static final Duration ADDRESS_KEPT = ContactLimits.ADDRESS_KEPT;

    public enum Outcome {
        SENT,
        /** Un champ manque, ou il est trop long. */
        INVALID,
        TOO_FAST,
        TOO_MANY,
        /** Le champ piège est rempli, ou la page ne vient pas du site. */
        REFUSED,
        /** Une panne : rien n'est enregistré. */
        FAILED
    }

    /**
     * Un formulaire envoyé.
     *
     * @param mark       la marque de la page
     * @param trap       le champ piège : un visiteur ne le voit pas, et le laisse vide
     * @param connection l'adresse de la connexion, qui n'est jamais gardée
     */
    public record Sending(ContactForm form, String mark, String trap, String connection, Language language) {
    }

    public record Answer(Outcome outcome, List<ContactForm.Fault> faults) {

        private static Answer of(Outcome outcome) {
            return new Answer(outcome, List.of());
        }
    }

    private final OpeningMarks marks;
    private final MessageSubjects subjects;
    private final ContactLimits limits;
    private final MessageEmails emails;
    private final KeyedDigests digests;
    private final JdbcClient database;
    private final Clock clock;

    ContactDesk(OpeningMarks marks, MessageSubjects subjects, ContactLimits limits, MessageEmails emails, KeyedDigests digests, JdbcClient database, Clock clock) {
        this.marks = marks;
        this.subjects = subjects;
        this.limits = limits;
        this.emails = emails;
        this.digests = digests;
        this.database = database;
        this.clock = clock;
    }

    /** Une marque neuve, pour une page qui s'ouvre. */
    public String newMark() {
        return marks.create();
    }

    /** Vrai si cette marque peut resservir au prochain essai. */
    public boolean knows(String mark) {
        return marks.read(mark).isPresent();
    }

    @Transactional
    public Answer receive(Sending sending) {
        ContactForm form = sending.form();
        Optional<MessageSubject> subject = subjects.find(form.subject());
        List<ContactForm.Fault> faults = form.faults(subject.orElse(null));
        if (!faults.isEmpty()) {
            return new Answer(Outcome.INVALID, faults);
        }
        Optional<Opening> opening = marks.read(sending.mark());
        if (opening.isEmpty() || (sending.trap() != null && !sending.trap().isBlank())) {
            return Answer.of(Outcome.REFUSED);
        }
        Instant now = clock.instant();
        if (now.isBefore(opening.get().at().plus(FASTEST))) {
            return Answer.of(Outcome.TOO_FAST);
        }
        byte[] digest = digestOf(opening.get(), form);
        limits.takeTurn();
        if (isKnown(digest)) {
            // Un double clic, ou un second essai après une coupure : ce message est déjà là.
            return Answer.of(Outcome.SENT);
        }
        if (!limits.countSending(sending.connection())) {
            return Answer.of(Outcome.TOO_MANY);
        }
        Message message = keep(form, subject.get(), sending.language(), digest, now);
        emails.announce(message);
        if (limits.countAcknowledgement(message.email())) {
            emails.acknowledge(message);
        }
        return Answer.of(Outcome.SENT);
    }

    /** La même page peut envoyer deux messages différents. Le même texte envoyé deux fois depuis elle n'en fait qu'un. */
    private byte[] digestOf(Opening opening, ContactForm form) {
        // Un retour à la ligne ne peut pas se trouver dans un champ d'une ligne : il les sépare sans ambiguïté.
        String content = String.join("\n", form.name(), form.email(), form.company(), form.subject(), form.other(), form.message());
        byte[] text = content.getBytes(StandardCharsets.UTF_8);
        byte[] all = ByteBuffer.allocate(opening.number().length + text.length).put(opening.number()).put(text).array();
        return digests.of("contact-sending", all);
    }

    private boolean isKnown(byte[] digest) {
        return database.sql("select exists (select 1 from message where sending = :sending)").param("sending", digest).query(Boolean.class).single();
    }

    private Message keep(ContactForm form, MessageSubject subject, Language language, byte[] digest, Instant now) {
        // Douze mois du calendrier : un message du 29 février s'efface le 28 février suivant.
        Instant eraseAt = now.atZone(Dates.PARIS).plus(KEPT).toInstant();
        String name = subject.name().fr() + (subject.other() ? " : " + form.other() : "");
        var message = new Message(UUID.randomUUID(), now, eraseAt, language, form.name(), form.email(), form.company(), name, form.message(),
                Message.Status.UNREAD, false);
        database.sql("""
                        insert into message (id, received_at, erase_at, language, name, email, company, subject, body, sending)
                        values (:id, :now, :end, :language, :name, :email, :company, :subject, :body, :sending)
                        """)
                .param("id", message.id())
                .param("now", Dates.toDatabase(now))
                .param("end", Dates.toDatabase(eraseAt))
                .param("language", language.code())
                .param("name", message.name())
                .param("email", message.email())
                .param("company", message.company())
                .param("subject", message.subject())
                .param("body", message.body())
                .param("sending", digest)
                .update();
        return message;
    }
}

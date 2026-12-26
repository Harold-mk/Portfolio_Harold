package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.message.Message;
import dev.harold.portfolio.core.message.MessageSubject;
import dev.harold.portfolio.core.message.MessageSubjects;
import dev.harold.portfolio.core.message.Messages;
import dev.harold.portfolio.core.message.Messages.Filter;
import dev.harold.portfolio.core.message.Messages.Listing;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

/** Rubrique Messages (A-09, U-12), et objets du formulaire dans Réglages (R-02). */
@RestController
@RequestMapping("/api")
class MessageController {

    /** La liste en montre cinquante, puis cinquante de plus à chaque clic. */
    static final int STEP = 50;
    /** Bien plus que ce que Harold fera défiler. */
    private static final int MOST = 5_000;

    /** Une ligne de la liste : le texte n'y est pas. */
    record Row(UUID id, String name, String company, String subject, Instant receivedAt, Message.Status status) {
    }

    /** @param none aucun message, même archivé */
    record Rows(List<Row> messages, boolean more, boolean none) {
    }

    record Unread(int count) {
    }

    record AnsweredForm(boolean answered) {
    }

    record ArchivedForm(boolean archived) {
    }

    record SubjectsForm(List<MessageSubject> subjects) {
    }

    private final Messages messages;
    private final MessageSubjects subjects;
    private final JsonMapper json;

    MessageController(Messages messages, MessageSubjects subjects, JsonMapper json) {
        this.messages = messages;
        this.subjects = subjects;
        this.json = json;
    }

    @GetMapping("/messages")
    Rows list(@RequestParam(defaultValue = "ALL") Filter filter, @RequestParam(defaultValue = "" + STEP) int count) {
        Listing listing = messages.list(filter, Math.clamp(count, 1, MOST));
        return new Rows(listing.messages().stream()
                .map(message -> new Row(message.id(), message.name(), message.company(), message.subject(), message.receivedAt(), message.status())).toList(),
                listing.more(), listing.messages().isEmpty() && messages.isEmpty());
    }

    /** Le nombre affiché dans le menu. */
    @GetMapping("/messages/unread")
    Unread unread() {
        return new Unread(messages.unread());
    }

    /** Ouvrir un message le marque comme lu : ce n'est donc pas une simple lecture. */
    @PostMapping("/messages/{id}/open")
    Message open(@PathVariable UUID id) {
        return messages.open(id);
    }

    @PostMapping("/messages/{id}/answered")
    Message answered(@PathVariable UUID id, @RequestBody AnsweredForm form) {
        return messages.markAsAnswered(id, form.answered());
    }

    @PostMapping("/messages/{id}/archived")
    Message archived(@PathVariable UUID id, @RequestBody ArchivedForm form) {
        return messages.archive(id, form.archived());
    }

    @PostMapping("/messages/{id}/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id, HttpServletRequest request) {
        messages.delete(id, RequestVisitor.of(request).deviceName());
    }

    @GetMapping("/message-subjects")
    List<MessageSubject> subjects() {
        return subjects.all();
    }

    /** La liste entière, dans son nouvel ordre. Chaque nom existe dans les deux langues (R-06). */
    @PostMapping("/message-subjects")
    List<MessageSubject> replaceSubjects(@RequestBody SubjectsForm form, HttpServletRequest request) {
        List<MessageSubject> wanted = form.subjects() == null ? List.of() : form.subjects().stream().filter(Objects::nonNull).toList();
        Texts.of(json.writeValueAsString(wanted));
        if (wanted.stream().anyMatch(subject -> subject.name().fr().isBlank() || subject.name().en().isBlank())) {
            throw new ProblemException(Problem.of("NAME_MISSING"));
        }
        return subjects.replace(wanted, RequestVisitor.of(request).deviceName());
    }
}

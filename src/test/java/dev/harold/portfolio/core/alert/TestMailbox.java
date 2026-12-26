package dev.harold.portfolio.core.alert;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.springframework.web.client.RestClient;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;

/** Mailpit, la messagerie d'essai : les e-mails du site y arrivent vraiment, et n'en sortent jamais. */
@TestConfiguration(proxyBeanMethods = false)
public class TestMailbox {

    /** @param automatic l'en-tête d'une réponse automatique, ou un texte vide */
    public record Email(String subject, List<String> recipients, String text, String html, String automatic) {
    }

    private record Address(@JsonProperty("Address") String address) {
    }

    private record Summary(@JsonProperty("ID") String id) {
    }

    private record Listing(List<Summary> messages) {
    }

    private record Message(@JsonProperty("ID") String id, @JsonProperty("Subject") String subject, @JsonProperty("To") List<Address> to,
                           @JsonProperty("Text") String text, @JsonProperty("HTML") String html) {
    }

    /** Fait partir les e-mails en attente, puis lit la boîte. Sur le site, une tâche régulière s'en charge. */
    public static class Inbox {

        private final RestClient mailpit;
        private final Mailbox mailbox;
        private final SecurityAlerts alerts;

        Inbox(GenericContainer<?> container, Mailbox mailbox, SecurityAlerts alerts) {
            this.mailpit = RestClient.create("http://" + container.getHost() + ":" + container.getMappedPort(8025));
            this.mailbox = mailbox;
            this.alerts = alerts;
        }

        public void empty() {
            mailpit.delete().uri("/api/v1/messages").retrieve().toBodilessEntity();
        }

        /** Les e-mails reçus, du plus ancien au plus récent. */
        public List<Email> read() {
            alerts.sendDueSummaries();
            mailbox.sendDue();
            return mailpit.get().uri("/api/v1/messages?limit=200").retrieve().body(Listing.class).messages().reversed().stream()
                    .map(summary -> mailpit.get().uri("/api/v1/message/{id}", summary.id()).retrieve().body(Message.class))
                    .map(message -> new Email(message.subject(), message.to().stream().map(Address::address).toList(), message.text(), message.html(),
                            automatic(message.id())))
                    .toList();
        }

        private String automatic(String id) {
            return mailpit.get().uri("/api/v1/message/{id}/headers", id).retrieve().body(new ParameterizedTypeReference<Map<String, List<String>>>() {
            }).getOrDefault("Auto-Submitted", List.of("")).getFirst();
        }

        public List<String> subjects() {
            return read().stream().map(Email::subject).toList();
        }
    }

    @Bean
    GenericContainer<?> mailpit() {
        return new GenericContainer<>("axllent/mailpit:v1.35.1")
                .withEnv("MP_DISABLE_VERSION_CHECK", "true")
                .withExposedPorts(1025, 8025)
                .waitingFor(Wait.forHttp("/readyz").forPort(8025));
    }

    @Bean
    DynamicPropertyRegistrar mailAddress(GenericContainer<?> mailpit) {
        return registry -> {
            registry.add("spring.mail.host", mailpit::getHost);
            registry.add("spring.mail.port", () -> mailpit.getMappedPort(1025));
        };
    }

    @Bean
    Inbox inbox(GenericContainer<?> mailpit, Mailbox mailbox, SecurityAlerts alerts) {
        return new Inbox(mailpit, mailbox, alerts);
    }
}

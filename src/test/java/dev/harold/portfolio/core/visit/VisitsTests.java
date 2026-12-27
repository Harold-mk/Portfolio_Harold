package dev.harold.portfolio.core.visit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.harold.portfolio.TestClock;
import dev.harold.portfolio.core.access.KeyedDigests;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;

/** Ce que le site transmet, et jusqu'à combien. Umami est remplacé par un témoin. */
class VisitsTests {

    private static final String BROWSER = "Mozilla/5.0 (essai)";

    private final TestClock clock = new TestClock();
    private final KeyedDigests digests = mock(KeyedDigests.class);
    private final Umami umami = mock(Umami.class);
    private final VisitLimits limits = new VisitLimits(digests, clock);
    private final Visits visits = new Visits(limits, umami);

    @BeforeEach
    void ready() {
        when(umami.isPresent()).thenReturn(true);
        when(digests.of(anyString(), any())).thenAnswer(call -> call.getArgument(1));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> sent() {
        ArgumentCaptor<Map<String, Object>> visit = ArgumentCaptor.captor();
        verify(umami).send(visit.capture(), anyString());
        return (Map<String, Object>) visit.getValue().get("payload");
    }

    @Test
    @DisplayName("R-24 : Umami reçoit la page, le site d'origine et une adresse coupée, rien d'autre")
    void onlyWhatIsAnnounced() {
        visits.count("/fr/blog", "www.linkedin.com", false, "203.0.113.42", BROWSER);
        assertThat(sent()).containsExactlyInAnyOrderEntriesOf(Map.of("website", Visits.WEBSITE, "hostname", "site", "url", "/fr/blog", "referrer", "https://www.linkedin.com/",
                "ip", "203.0.113.0", "browser", "", "os", "", "device", ""));
    }

    @Test
    @DisplayName("R-24 : le téléchargement du CV est un événement à part")
    void cv() {
        visits.count("/fr", "", true, "203.0.113.42", BROWSER);
        assertThat(sent()).containsEntry("name", "cv").doesNotContainKey("referrer");
    }

    @ParameterizedTest(name = "{0} devient {1}")
    @CsvSource({"203.0.113.42, 203.0.113.0", "2001:db8:1234:5678:9abc:def0:1234:5678, 2001:db8:1234:0:0:0:0:0", "127.0.0.1, 127.0.0.0"})
    @DisplayName("R-24 : l'adresse de connexion est coupée avant de partir")
    void cut(String connection, String kept) {
        assertThat(Visits.cut(connection)).isEqualTo(kept);
    }

    @ParameterizedTest(name = "« {0} »")
    @CsvSource({"'https://exemple.fr/profil?nom=secret'", "exemple.fr/profil", "'un deux'", "localhost", "'<script>.fr'", "'x@exemple.fr'"})
    @DisplayName("R-24 : une origine qui n'est pas un simple nom de site n'est pas transmise")
    void strangeOrigins(String from) {
        visits.count("/fr", from, false, "203.0.113.42", BROWSER);
        assertThat(sent()).doesNotContainKey("referrer");
    }

    @Test
    @DisplayName("SEC-11 : 300 pages par heure pour une connexion, et l'empreinte s'efface après une heure")
    void threeHundredPages() {
        for (int i = 0; i < 320; i++) {
            visits.count("/fr", "", false, "203.0.113.42", BROWSER);
        }
        verify(umami, times(VisitLimits.PAGES)).send(any(), anyString());
        visits.count("/fr", "", false, "203.0.113.43", BROWSER);
        verify(umami, times(VisitLimits.PAGES + 1)).send(any(), anyString());

        clock.advance(VisitLimits.KEPT.minus(Duration.ofSeconds(1)));
        limits.forgetOld();
        assertThat(limits.size()).isEqualTo(2);
        clock.advance(Duration.ofSeconds(1));
        limits.forgetOld();
        assertThat(limits.size()).isZero();
        visits.count("/fr", "", false, "203.0.113.42", BROWSER);
        verify(umami, times(VisitLimits.PAGES + 2)).send(any(), anyString());
    }

    @Test
    @DisplayName("SEC-11 : en IPv6, un même accès à Internet compte pour une seule connexion")
    void oneAccess() {
        for (int i = 0; i < 320; i++) {
            visits.count("/fr", "", false, "2001:db8:1234:5678::" + Integer.toHexString(i + 1), BROWSER);
        }
        verify(umami, times(VisitLimits.PAGES)).send(any(), anyString());
    }

    @Test
    @DisplayName("Fiche 8 : une demande sans nom de navigateur n'est pas comptée")
    void noBrowser() {
        visits.count("/fr", "", false, "203.0.113.42", " ");
        visits.count("/fr", "", false, "203.0.113.42", null);
        verify(umami, never()).send(any(), anyString());
    }
}

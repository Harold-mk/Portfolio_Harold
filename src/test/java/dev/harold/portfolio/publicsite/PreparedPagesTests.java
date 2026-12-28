package dev.harold.portfolio.publicsite;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.harold.portfolio.TestClock;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.publicsite.PublicPages.Sheet;
import dev.harold.portfolio.publicsite.PublicPages.Written;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Les pages gardées en mémoire, avec un faux site de deux pages. */
class PreparedPagesTests {

    private final PublicPages site = mock(PublicPages.class);
    private final SiteChanges changes = mock(SiteChanges.class);
    private final TestClock clock = new TestClock();
    private final PreparedPages prepared = new PreparedPages(site, changes, clock);

    private void shows(Sheet... sheets) {
        when(site.all()).thenReturn(List.of(sheets));
    }

    private static Sheet sheet(String path, String content) {
        return new Sheet(path, () -> new Written(content, Optional.empty()), Optional.empty(), true);
    }

    private static Sheet broken(String path) {
        return new Sheet(path, () -> {
            throw new IllegalStateException("panne provoquée par le test");
        }, Optional.empty(), true);
    }

    private String read(String path) {
        return prepared.find(path).map(page -> new String(page.html(), StandardCharsets.UTF_8)).orElse(null);
    }

    @Test
    @DisplayName("R-08 : une page garde son ancienne version si la nouvelle ne peut pas être préparée")
    void aBrokenPageKeepsItsLastVersion() {
        shows(sheet("/fr", "Accueil"), sheet("/fr/blog", "Blog"));
        prepared.prepare();
        shows(broken("/fr"), sheet("/fr/blog", "Blog, suite"));
        prepared.prepare();

        assertThat(read("/fr")).isEqualTo("Accueil");
        assertThat(read("/fr/blog")).isEqualTo("Blog, suite");
    }

    @Test
    @DisplayName("R-08 : une page qui n'a jamais pu être préparée est une panne, pas une page introuvable")
    void aPageThatNeverWorkedIsAFailure() {
        shows(broken("/fr"));

        assertThatThrownBy(() -> prepared.find("/fr")).isInstanceOf(IllegalStateException.class);
        assertThat(prepared.find("/fr/inconnue")).isEmpty();
        shows(sheet("/fr", "Accueil"));
        assertThat(read("/fr")).isEqualTo("Accueil");
    }

    @Test
    @DisplayName("R-08 : sans la base, toutes les anciennes pages restent en ligne")
    void nothingIsLostWithoutTheDatabase() {
        shows(sheet("/fr", "Accueil"));
        when(site.images()).thenReturn(Set.of("abc-480.webp"));
        prepared.prepare();
        when(site.all()).thenThrow(new IllegalStateException("base arrêtée par le test"));
        prepared.prepare();

        assertThat(read("/fr")).isEqualTo("Accueil");
        assertThat(prepared.image("abc-480.webp")).isPresent();
    }

    @Test
    @DisplayName("R-08, V-13 : une page retirée du site n'est plus gardée")
    void aRemovedPageIsForgotten() {
        shows(sheet("/fr", "Accueil"), sheet("/fr/realisations/essai", "Essai"));
        when(site.images()).thenReturn(Set.of("abc-480.webp"));
        prepared.prepare();
        shows(sheet("/fr", "Accueil"));
        when(site.images()).thenReturn(Set.of());
        prepared.prepare();

        assertThat(prepared.find("/fr/realisations/essai")).isEmpty();
        assertThat(prepared.image("abc-480.webp")).isEmpty();
    }

    @Test
    @DisplayName("SEC-13, SEC-17 : le nom qui mène au fichier est celui que le site a gardé, jamais celui qui a été reçu")
    void theSiteUsesItsOwnNames() {
        String kept = "abc-480.webp";
        when(site.images()).thenReturn(Set.of(kept));
        prepared.prepare();

        String asked = new String(kept.toCharArray());
        assertThat(prepared.image(asked)).containsSame(kept);
        for (String other : List.of("abc-481.webp", "../abc-480.webp", "ABC-480.webp", "")) {
            assertThat(prepared.image(other)).as(other).isEmpty();
        }
    }

    @Test
    @DisplayName("R-08 : un changement fait par une commande à part est vu, et rien n'est refait sans raison")
    void aChangeMadeElsewhereIsSeen() {
        shows(sheet("/fr", "Accueil"));
        prepared.prepare();
        shows(sheet("/fr", "Accueil, suite"));
        prepared.prepareIfChanged();
        assertThat(read("/fr")).isEqualTo("Accueil");

        when(changes.count()).thenReturn(1L);
        prepared.prepareIfChanged();
        assertThat(read("/fr")).isEqualTo("Accueil, suite");
    }

    @Test
    @DisplayName("R-08 : un contrôle qui tombe pendant une préparation l'attend, et ne la refait pas")
    void aCheckDuringAPreparationDoesNotRepeatIt() throws InterruptedException {
        prepared.prepare();
        when(changes.count()).thenReturn(1L);
        var check = new Thread(prepared::prepareIfChanged);
        when(site.all()).thenAnswer(question -> {
            check.start();
            // Le contrôle a vu le changement, et attend : cette préparation tient le verrou.
            while (check.getState() != Thread.State.BLOCKED) {
                Thread.onSpinWait();
            }
            return List.of(sheet("/fr", "Accueil"));
        });
        prepared.prepare();
        check.join();
        verify(site, times(2)).all();
    }

    @Test
    @DisplayName("R-08 : une page qui a échoué est préparée de nouveau, sans attendre un changement")
    void aFailureIsTriedAgain() {
        shows(sheet("/fr", "Accueil"));
        prepared.prepare();
        shows(broken("/fr"));
        prepared.prepare();
        shows(sheet("/fr", "Accueil, suite"));
        prepared.prepareIfChanged();

        assertThat(read("/fr")).isEqualTo("Accueil, suite");
    }

    @Test
    @DisplayName("Q-05, R-08 : si le plan du site échoue, les pages vont en ligne, et le plan suit à l'essai suivant")
    void pagesDoNotWaitForTheMap() {
        shows(sheet("/fr", "Accueil"));
        when(site.map(Map.of("/fr", "Accueil"))).thenThrow(new IllegalStateException("panne provoquée par le test")).thenReturn("le plan");
        prepared.prepare();
        assertThat(read("/fr")).isEqualTo("Accueil");

        prepared.prepareIfChanged();
        assertThat(prepared.map()).hasValue("le plan");
    }

    @Test
    @DisplayName("R-20 : quand « nouveau » a fait son temps, les pages se préparent encore une fois, sans aucun changement")
    void newArticlesGrowOld() {
        shows(sheet("/fr/blog", "nouveau"));
        when(site.endOfNew()).thenReturn(Optional.of(clock.instant().plus(Duration.ofDays(14))));
        prepared.prepare();
        shows(sheet("/fr/blog", "un article"));
        when(site.endOfNew()).thenReturn(Optional.empty());

        clock.advance(Duration.ofDays(13));
        prepared.prepareIfChanged();
        assertThat(read("/fr/blog")).isEqualTo("nouveau");
        clock.advance(Duration.ofDays(1));
        prepared.prepareIfChanged();
        assertThat(read("/fr/blog")).isEqualTo("un article");
        verify(site, times(2)).all();
        prepared.prepareIfChanged();
        verify(site, times(2)).all();
    }
}

package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import java.time.LocalDate;
import java.util.List;

/**
 * Une page légale (L-01, L-02). Ses textes sont dans messages.properties, et non dans l'administration : ses durées suivent celles du code (V-06).
 *
 * @param owner   le nom complet de Harold, gardé dans la base seulement (D-3.2)
 * @param updated le jour de la dernière mise à jour, dans la langue de la page
 * @param parts   le nom de chaque partie, dans l'ordre du sommaire
 */
public record LegalPage(String owner, String updated, List<String> parts) {

    /** Change avec les textes : un test compare leur empreinte à celle de ce jour. */
    static final LocalDate UPDATED = LocalDate.of(2026, 12, 27);

    static LegalPage of(SitePage page, String owner, Language language) {
        return new LegalPage(owner, Days.withYear(UPDATED, language), page == SitePage.LEGAL_NOTICE
                ? List.of("legal-notice.publisher", "legal-notice.host", "legal-notice.contents", "legal-notice.finance", "legal-notice.fonts")
                : List.of("privacy.data", "privacy.grounds", "privacy.access", "privacy.visits", "privacy.rights"));
    }
}

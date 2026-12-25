package dev.harold.portfolio.core.settings;

import dev.harold.portfolio.core.Links;
import dev.harold.portfolio.core.RefusedChangeException;
import dev.harold.portfolio.core.RefusedChangeException.Reason;
import dev.harold.portfolio.core.SiteChanges;
import dev.harold.portfolio.core.journal.Journal;
import dev.harold.portfolio.core.journal.JournalAction;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Coordonnées du pied de page, et nom complet lu par Google seulement (D-3.2). Un réglage jamais écrit est un texte vide. */
@Service
public class SiteSettings {

    public enum Setting {
        EMAIL("E-mail affiché"),
        LINKEDIN("LinkedIn"),
        GITHUB("GitHub"),
        FULL_NAME("Nom complet");

        private final String title;

        Setting(String title) {
            this.title = title;
        }
    }

    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+");

    private final JdbcClient database;
    private final Journal journal;
    private final SiteChanges changes;

    SiteSettings(JdbcClient database, Journal journal, SiteChanges changes) {
        this.database = database;
        this.journal = journal;
        this.changes = changes;
    }

    public String get(Setting setting) {
        return database.sql("select value from site_setting where name = :name").param("name", setting.name()).query(String.class).optional().orElse("");
    }

    /** @param value un texte vide retire le lien du site */
    @Transactional
    public void change(Setting setting, String value, String device) {
        String written = value.strip();
        check(setting, written);
        if (written.equals(get(setting))) {
            return;
        }
        database.sql("insert into site_setting (name, value) values (:name, :value) on conflict (name) do update set value = :value")
                .param("name", setting.name())
                .param("value", written)
                .update();
        journal.record(JournalAction.SETTINGS_CHANGED, device, setting.title);
        changes.record();
    }

    private static void check(Setting setting, String value) {
        if (value.isEmpty()) {
            return;
        }
        if (setting == Setting.EMAIL && !EMAIL.matcher(value).matches()) {
            throw new RefusedChangeException(Reason.NOT_AN_EMAIL);
        }
        if ((setting == Setting.LINKEDIN || setting == Setting.GITHUB) && !Links.isSafe(value)) {
            throw new RefusedChangeException(Reason.NOT_A_LINK);
        }
    }
}

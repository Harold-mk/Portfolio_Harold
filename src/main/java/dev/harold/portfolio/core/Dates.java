package dev.harold.portfolio.core;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Dates pour la base, et dates écrites en français à l'heure de Paris. */
public final class Dates {

    /** L'heure des visiteurs et de Harold, où que soit le serveur. */
    public static final ZoneId PARIS = ZoneId.of("Europe/Paris");
    // L'espace insécable garde « 14 h 05 » sur une seule ligne.
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("H'\u00a0h\u00a0'mm", Locale.FRENCH);
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MMMM", Locale.FRENCH);

    private Dates() {
    }

    public static OffsetDateTime toDatabase(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    public static Instant fromDatabase(ResultSet row, String column) throws SQLException {
        OffsetDateTime value = row.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    /** « 14 h 05 » */
    public static String time(Instant instant) {
        return TIME.format(instant.atZone(PARIS));
    }

    /** « 25 décembre à 14 h 05 » */
    public static String dayAndTime(Instant instant) {
        ZonedDateTime date = instant.atZone(PARIS);
        String day = date.getDayOfMonth() == 1 ? "1er" : String.valueOf(date.getDayOfMonth());
        return day + "\u00a0" + MONTH.format(date) + " à " + TIME.format(date);
    }
}

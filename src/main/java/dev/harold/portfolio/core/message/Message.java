package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.Language;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;

/**
 * Un message reçu (A-09).
 *
 * @param eraseAt  le moment où il s'efface seul (R-09)
 * @param language la langue de la page où il a été écrit
 * @param subject  l'objet tel qu'il était à l'arrivée, en français
 * @param archived rangé, sans perdre son statut
 */
public record Message(UUID id, Instant receivedAt, Instant eraseAt, Language language, String name, String email, String company, String subject,
                      String body, Status status, boolean archived) {

    public enum Status { UNREAD, READ, ANSWERED }

    static Message read(ResultSet row, int number) throws SQLException {
        return new Message(row.getObject("id", UUID.class), Dates.fromDatabase(row, "received_at"), Dates.fromDatabase(row, "erase_at"),
                Language.fromCode(row.getString("language")).orElseThrow(), row.getString("name"), row.getString("email"), row.getString("company"),
                row.getString("subject"), row.getString("body"), Status.valueOf(row.getString("status")), row.getBoolean("archived"));
    }
}

package dev.harold.portfolio.core.access;

import dev.harold.portfolio.core.Dates;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.encrypt.BytesEncryptor;
import org.springframework.stereotype.Repository;

/** Le compte et ses codes de secours, dans la base. */
@Repository
class Administrators {

    record BackupCodeHash(long id, String hash) {
    }

    private final JdbcClient database;
    private final BytesEncryptor encryptor;
    private final Clock clock;

    Administrators(JdbcClient database, BytesEncryptor encryptor, Clock clock) {
        this.database = database;
        this.encryptor = encryptor;
        this.clock = clock;
    }

    Optional<Administrator> find() {
        return database.sql("select * from administrator")
                .query((row, number) -> new Administrator(row.getString("email"), row.getString("password_hash"),
                        Dates.fromDatabase(row, "password_changed_at"), row.getBytes("app_key"),
                        Dates.fromDatabase(row, "app_linked_at"), row.getObject("session_stamp", UUID.class),
                        Dates.fromDatabase(row, "closed_at")))
                .optional();
    }

    AppKey appKeyOf(Administrator administrator) {
        return new AppKey(encryptor.decrypt(administrator.encryptedAppKey()));
    }

    void replace(String email, String passwordHash, AppKey key, long lastCodeStep) {
        database.sql("""
                        insert into administrator (email, password_hash, password_changed_at, app_key, app_linked_at, last_code_step, session_stamp)
                        values (:email, :hash, :now, :key, :now, :step, :stamp)
                        on conflict (id) do update
                           set email = excluded.email, password_hash = excluded.password_hash, password_changed_at = excluded.password_changed_at,
                               app_key = excluded.app_key, app_linked_at = excluded.app_linked_at, last_code_step = excluded.last_code_step,
                               session_stamp = excluded.session_stamp, closed_at = null
                        """)
                .param("email", email)
                .param("hash", passwordHash)
                .param("now", Dates.toDatabase(clock.instant()))
                .param("key", encryptor.encrypt(key.bytes()))
                .param("step", lastCodeStep)
                .param("stamp", UUID.randomUUID())
                .update();
    }

    /** Une nouvelle marque de session ferme aussi toutes celles qui sont ouvertes (SEC-04). */
    void close() {
        database.sql("update administrator set closed_at = :now, session_stamp = :stamp")
                .param("now", Dates.toDatabase(clock.instant()))
                .param("stamp", UUID.randomUUID())
                .update();
    }

    void changePassword(String passwordHash) {
        database.sql("update administrator set password_hash = :hash, password_changed_at = :now, session_stamp = :stamp")
                .param("hash", passwordHash)
                .param("now", Dates.toDatabase(clock.instant()))
                .param("stamp", UUID.randomUUID())
                .update();
    }

    void changeAppKey(AppKey key, long lastCodeStep) {
        database.sql("update administrator set app_key = :key, app_linked_at = :now, last_code_step = :step")
                .param("key", encryptor.encrypt(key.bytes()))
                .param("now", Dates.toDatabase(clock.instant()))
                .param("step", lastCodeStep)
                .update();
    }

    /** Marque un code comme utilisé. Faux s'il a déjà servi, même quand deux demandes arrivent en même temps. */
    boolean useCodeOfStep(long step) {
        return database.sql("update administrator set last_code_step = :step where last_code_step < :step").param("step", step).update() == 1;
    }

    List<BackupCodeHash> unusedBackupCodes() {
        return database.sql("select id, code_hash from backup_code where used_at is null order by id")
                .query((row, number) -> new BackupCodeHash(row.getLong("id"), row.getString("code_hash")))
                .list();
    }

    boolean useBackupCode(long id) {
        return database.sql("update backup_code set used_at = :now where id = :id and used_at is null")
                .param("now", Dates.toDatabase(clock.instant()))
                .param("id", id)
                .update() == 1;
    }

    void replaceBackupCodes(List<String> hashes) {
        database.sql("delete from backup_code").update();
        for (String hash : hashes) {
            database.sql("insert into backup_code (code_hash) values (:hash)").param("hash", hash).update();
        }
    }
}

package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import dev.harold.portfolio.core.access.AccessLinks;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import org.bouncycastle.util.encoders.Base32;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SecretsInDatabaseTests extends AdminTest {

    /** Lit toutes les tables, tous les champs, comme le ferait un voleur de la base. */
    private String wholeDatabase() {
        List<String> tables = database.sql("select format('%I.%I', schemaname, tablename) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')")
                .query(String.class).list();
        assertThat(tables).contains("public.administrator", "public.backup_code", "public.journal", "public.outgoing_email");
        return String.join("\n", tables.stream()
                .map(table -> database.sql("select coalesce(string_agg(content::text, E'\\n'), '') from " + table + " content").query(String.class).single())
                .toList()).toLowerCase(Locale.ROOT);
    }

    @Test
    @DisplayName("SEC-02 : la base ne laisse lire ni mot de passe, ni code, ni clé, ni jeton")
    void nothingSecretCanBeRead() {
        createAccount(firefox(), EMAIL, PASSWORD);
        Browser harold = signIn(firefox());
        String usedCode = nextCode();
        assertThat(harold.post("/api/security/confirmation", "action", "BACKUP_CODES", "password", PASSWORD, "code", usedCode).status()).isEqualTo(204);
        tryPassword(chrome(), WRONG_PASSWORD);
        String linkToken = links.create();

        var secrets = new ArrayList<String>(List.of(PASSWORD, WRONG_PASSWORD, linkToken, harold.cookies.get("device"), harold.cookies.get("JSESSIONID"), usedCode));
        secrets.add(Base32.toBase32String(phone));
        backupCodes.forEach(code -> secrets.addAll(List.of(code, code.replace("-", ""))));
        List<byte[]> raw = new ArrayList<>(secrets.stream().map(secret -> secret.getBytes(StandardCharsets.UTF_8)).toList());
        raw.add(phone);
        raw.add(Base64.getUrlDecoder().decode(linkToken));
        raw.forEach(bytes -> {
            secrets.add(HexFormat.of().formatHex(bytes));
            secrets.add(Base64.getEncoder().withoutPadding().encodeToString(bytes));
        });

        String content = wholeDatabase();
        // La lecture est complète : ce qui n'est pas secret s'y trouve bien.
        assertThat(content).contains(EMAIL, "firefox sous windows");
        for (String secret : secrets) {
            assertThat(content).doesNotContain(secret.toLowerCase(Locale.ROOT));
        }
    }

    @Test
    @DisplayName("SEC-02 : le mot de passe et les codes de secours sont hachés avec Argon2id, 19 Mo de mémoire")
    void hashesUseArgon2id() {
        createAccount();
        List<String> hashes = database.sql("select password_hash from administrator union all select code_hash from backup_code").query(String.class).list();
        assertThat(hashes).hasSize(11).doesNotHaveDuplicates().allMatch(hash -> hash.startsWith("$argon2id$v=19$m=19456,t=2,p=1$"));
    }

    @Test
    @DisplayName("SEC-02 : la même clé chiffrée deux fois donne deux textes différents")
    void encryptionNeverRepeats() {
        createAccount();
        byte[] first = database.sql("select app_key from administrator").query(byte[].class).single();
        createAccount();
        byte[] second = database.sql("select app_key from administrator").query(byte[].class).single();
        assertThat(first).hasSameSizeAs(second).isNotEqualTo(second);
    }

    @Test
    @DisplayName("SEC-06 : seule l'empreinte du lien est gardée")
    void onlyTheDigestOfTheLinkIsKept() {
        links.create();
        assertThat(database.sql("select token_digest from access_link").query(byte[].class).single()).hasSize(32);
        assertThat(AccessLinks.VALID_FOR.toMinutes()).isEqualTo(15);
    }
}

package dev.harold.portfolio.core.access;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import org.bouncycastle.util.encoders.Base32;

/** Clé partagée avec l'application de codes du téléphone (A-02). Elle n'est jamais écrite en clair dans la base. */
public final class AppKey {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String ISSUER = "Harold";

    private final byte[] bytes;

    AppKey(byte[] bytes) {
        this.bytes = bytes.clone();
    }

    /** 160 bits, la taille conseillée par la norme des codes (RFC 4226). */
    public static AppKey create() {
        byte[] bytes = new byte[20];
        RANDOM.nextBytes(bytes);
        return new AppKey(bytes);
    }

    byte[] bytes() {
        return bytes.clone();
    }

    /** La clé à saisir à la main, par groupes de quatre lettres. */
    public String readable() {
        return base32().replaceAll("(.{4})(?!$)", "$1 ");
    }

    /** L'adresse contenue dans le QR code, comprise par toutes les applications de codes. */
    public QrCode qrCode(String email) {
        String account = URLEncoder.encode(email, StandardCharsets.UTF_8).replace("+", "%20");
        return QrCode.of("otpauth://totp/" + ISSUER + ":" + account + "?secret=" + base32() + "&issuer=" + ISSUER);
    }

    private String base32() {
        return Base32.toBase32String(bytes);
    }

    @Override
    public String toString() {
        return "AppKey";
    }
}

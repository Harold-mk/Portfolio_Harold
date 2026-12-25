package dev.harold.portfolio.core.access;

import static org.assertj.core.api.Assertions.assertThat;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class AppCodesTests {

    private final AppCodes codes = new AppCodes();

    @ParameterizedTest(name = "à {0} s, le code est {1}")
    @DisplayName("A-02 : les codes sont ceux de la norme RFC 6238")
    @CsvSource({"20000000000, 353130", "1111111109, 081804", "1234567890, 005924", "2000000000, 279037"})
    void followsTheStandard(long seconds, String code) {
        var key = new AppKey("12345678901234567890".getBytes(StandardCharsets.US_ASCII));
        Instant now = Instant.ofEpochSecond(seconds);
        assertThat(codes.stepOf(code, key, now)).hasValue(seconds / 30);
        // Un téléphone un peu en avance ou en retard reste accepté, pas plus.
        assertThat(codes.stepOf(code, key, now.plusSeconds(30))).hasValue(seconds / 30);
        assertThat(codes.stepOf(code, key, now.minusSeconds(30))).hasValue(seconds / 30);
        assertThat(codes.stepOf(code, key, now.plusSeconds(60))).isEmpty();
        assertThat(codes.stepOf(code, key, now.minusSeconds(60))).isEmpty();
    }

    @Test
    @DisplayName("A-02 : le QR code contient la clé et l'e-mail, et une caméra sait le lire")
    void qrCodeCanBeRead() throws Exception {
        AppKey key = AppKey.create();
        QrCode qrCode = key.qrCode("harold+essai@example.com");

        int scale = 4;
        int side = qrCode.size() * scale;
        int[] pixels = new int[side * side];
        Arrays.fill(pixels, 0xFFFFFF);
        var line = Pattern.compile("M(\\d+) (\\d+)h(\\d+)v1h-\\d+z").matcher(qrCode.path());
        while (line.find()) {
            for (int x = Integer.parseInt(line.group(1)) * scale; x < (Integer.parseInt(line.group(1)) + Integer.parseInt(line.group(3))) * scale; x++) {
                for (int y = Integer.parseInt(line.group(2)) * scale; y < (Integer.parseInt(line.group(2)) + 1) * scale; y++) {
                    pixels[y * side + x] = 0;
                }
            }
        }
        var image = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(side, side, pixels)));
        assertThat(new QRCodeReader().decode(image).getText())
                .isEqualTo("otpauth://totp/Harold:harold%2Bessai%40example.com?secret=" + key.readable().replace(" ", "") + "&issuer=Harold");
    }
}

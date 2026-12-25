package dev.harold.portfolio.core.access;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import java.util.Map;

/**
 * Un QR code sous forme de tracé SVG : il se dessine à toutes les tailles, sans fabriquer d'image.
 *
 * @param size côté du dessin, en carrés, avec la marge blanche de quatre carrés que la norme demande
 * @param path tracé des carrés noirs
 */
public record QrCode(int size, String path) {

    static QrCode of(String content) {
        BitMatrix squares;
        try {
            squares = new QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, 0, 0, Map.of(EncodeHintType.MARGIN, 4));
        } catch (WriterException failure) {
            throw new IllegalStateException("Le QR code n'a pas pu être dessiné", failure);
        }
        var path = new StringBuilder();
        for (int y = 0; y < squares.getHeight(); y++) {
            for (int x = 0; x < squares.getWidth(); x++) {
                int start = x;
                while (x < squares.getWidth() && squares.get(x, y)) {
                    x++;
                }
                if (x > start) {
                    path.append('M').append(start).append(' ').append(y).append('h').append(x - start).append("v1h-").append(x - start).append('z');
                }
            }
        }
        return new QrCode(squares.getWidth(), path.toString());
    }
}

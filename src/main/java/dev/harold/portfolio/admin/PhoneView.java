package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.AppKey;
import dev.harold.portfolio.core.access.QrCode;

/** Ce qu'il faut montrer pour relier un téléphone : le QR code, et la clé à saisir sans appareil photo. */
record PhoneView(String key, QrCode qrCode) {

    static PhoneView of(AppKey key, String email) {
        return new PhoneView(key.readable(), key.qrCode(email));
    }
}

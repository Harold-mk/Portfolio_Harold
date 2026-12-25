package dev.harold.portfolio.core.access;

import java.time.Instant;
import java.util.UUID;

/** A-01 : le seul compte de l'administration. */
record Administrator(String email, String passwordHash, Instant passwordChangedAt, byte[] encryptedAppKey, Instant appLinkedAt,
                     UUID sessionStamp) {
}

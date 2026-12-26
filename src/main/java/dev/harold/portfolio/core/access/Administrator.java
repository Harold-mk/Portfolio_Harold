package dev.harold.portfolio.core.access;

import java.time.Instant;
import java.util.UUID;

/** A-01 : le seul compte de l'administration. @param closedAt le moment où elle a été fermée (SEC-32), ou rien */
record Administrator(String email, String passwordHash, Instant passwordChangedAt, byte[] encryptedAppKey, Instant appLinkedAt,
                     UUID sessionStamp, Instant closedAt) {
}

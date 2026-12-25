package dev.harold.portfolio.core.journal;

/** Ce que le journal retient. Le nom est écrit dans la base : il ne change plus. */
public enum JournalAction {
    SIGNED_IN,
    SIGNED_IN_FROM_NEW_DEVICE,
    BACKUP_CODE_USED,
    WRONG_CREDENTIALS,
    WRONG_CODE,
    ACCESS_BLOCKED,
    REFUSED_WHILE_BLOCKED,
    SIGNED_OUT,
    SESSION_EXPIRED,
    PASSWORD_CHANGED,
    PHONE_LINKED,
    BACKUP_CODES_CREATED,
    ACCESS_LINK_CREATED,
    ACCESS_LINK_REFUSED,
    ACCESS_RESTORED
}

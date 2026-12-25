-- Accès à l'administration : le compte, ses appareils, ses codes de secours, le journal et les alertes.
-- Aucune valeur secrète n'est lisible ici (SEC-02) : tout est haché ou chiffré par l'application.

-- A-01 : un seul compte. La contrainte sur l'identifiant interdit une deuxième ligne.
create table administrator (
    id                  smallint primary key default 1 check (id = 1),
    email               text        not null,
    password_hash       text        not null,
    password_changed_at timestamptz not null,
    app_key             bytea       not null,
    app_linked_at       timestamptz not null,
    -- A-02 : numéro de la dernière demi-minute dont le code a servi. Un code ne sert qu'une fois.
    last_code_step      bigint      not null,
    -- SEC-04 : change avec le mot de passe. Une session ouverte avant porte l'ancienne valeur, et se ferme.
    session_stamp       uuid        not null
);
comment on column administrator.app_key is 'Clé de l''application de codes, chiffrée avec une clé gardée hors de la base';

create table backup_code (
    id        bigint generated always as identity primary key,
    code_hash text not null,
    used_at   timestamptz
);

-- SEC-03 : un appareil est reconnu grâce à un cookie, dont seule l'empreinte est gardée.
create table known_device (
    id               uuid primary key,
    token_digest     bytea       not null unique,
    name             text        not null,
    recognized_until timestamptz not null
);

-- V-04, SEC-03 : un compteur par appareil reconnu, et un seul pour tous les inconnus (sans appareil).
create table attempt_counter (
    device_id       uuid references known_device on delete cascade,
    failures        integer not null default 0,
    last_attempt_at timestamptz,
    blocked_until   timestamptz,
    unique nulls not distinct (device_id)
);
insert into attempt_counter (device_id) values (null);

-- SEC-06 : le lien affiché par la commande du serveur. Un nouveau lien remplace l'ancien.
create table access_link (
    id           smallint primary key default 1 check (id = 1),
    token_digest bytea       not null,
    expires_at   timestamptz not null
);

-- R-23, SEC-29 : gardé 12 mois. Ni mot de passe ni code.
create table journal (
    id          bigint generated always as identity primary key,
    happened_at timestamptz not null,
    action      text        not null,
    device      text,
    -- Les essais refusés pendant un blocage tiennent sur une ligne : un robot ne peut pas remplir le disque.
    times       integer     not null default 1
);
create index journal_happened_at on journal (happened_at);

-- SEC-30 : les alertes qu'un inconnu peut répéter. La première part, les suivantes attendent un résumé.
create table alert_digest (
    kind       text primary key,
    recipient  text        not null,
    ends_at    timestamptz not null,
    repeats    integer     not null default 0,
    attempts   integer     not null default 0,
    first_at   timestamptz,
    last_at    timestamptz
);

-- Les e-mails à envoyer. Un envoi qui échoue est retenté, et la ligne disparaît une fois l'e-mail parti.
create table outgoing_email (
    id              bigint generated always as identity primary key,
    recipient       text        not null,
    subject         text        not null,
    paragraphs      text[]      not null,
    created_at      timestamptz not null,
    attempts        integer     not null default 0,
    next_attempt_at timestamptz not null
);

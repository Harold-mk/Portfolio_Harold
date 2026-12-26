-- Les objets du formulaire (R-02), dans l'ordre choisi par Harold. « Autre » ne se supprime pas et reste le dernier.
-- Un objet retiré n'a plus de place, mais il garde son nom : une page ouverte avant ce changement peut encore l'envoyer.
create table message_subject (
    id       uuid    primary key,
    name_fr  text    not null,
    name_en  text    not null,
    other    boolean not null default false,
    position integer
);

insert into message_subject (id, name_fr, name_en, other, position) values
    (gen_random_uuid(), 'Un stage', 'Internship', false, 1),
    (gen_random_uuid(), 'Une alternance', 'Apprenticeship', false, 2),
    (gen_random_uuid(), 'Un projet', 'Project', false, 3),
    (gen_random_uuid(), 'Une question', 'Question', false, 4),
    (gen_random_uuid(), 'Autre', 'Other', true, 5);

-- Les messages reçus (A-09). Le site ne garde ni l'adresse de connexion, ni le navigateur.
create table message (
    id          uuid        primary key,
    received_at timestamptz not null,
    -- R-09 : le moment où il s'efface seul, 12 mois après son arrivée.
    erase_at    timestamptz not null,
    language    text        not null check (language in ('fr', 'en')),
    name        text        not null,
    email       text        not null,
    company     text        not null,
    -- Écrit à l'arrivée, en français. Il ne change plus, même si la liste des objets change.
    subject     text        not null,
    body        text        not null,
    status      text        not null default 'UNREAD' check (status in ('UNREAD', 'READ', 'ANSWERED')),
    archived    boolean     not null default false,
    -- L'empreinte de cet envoi : le même formulaire envoyé deux fois ne donne qu'un message.
    sending     bytea       not null unique
);
create index on message (received_at desc);
create index on message (erase_at);

-- SEC-11 : les envois d'une même connexion depuis une heure. Seule son empreinte est gardée, jamais l'adresse.
create table contact_sending (
    connection bytea       not null,
    sent_at    timestamptz not null
);
create index on contact_sending (connection, sent_at);

-- SEC-12 : les adresses qui ont reçu un accusé depuis 24 heures, par leur empreinte.
create table contact_acknowledgement (
    address bytea       not null,
    sent_at timestamptz not null
);

-- R-04 : vingt alertes en 24 heures, puis un seul résumé.
create table message_digest (
    id        smallint    primary key default 1 check (id = 1),
    recipient text        not null,
    ends_at   timestamptz not null,
    alerts    integer     not null default 1,
    repeats   integer     not null default 0,
    first_at  timestamptz,
    last_at   timestamptz
);

alter table outgoing_email
    add column kind       text        not null default 'ALERT',
    add column language   text        not null default 'fr',
    -- V-14 : un accusé qui n'est pas parti à ce moment est abandonné.
    add column expires_at timestamptz,
    -- Un message supprimé emporte ses e-mails en attente.
    add column message_id uuid references message on delete cascade;

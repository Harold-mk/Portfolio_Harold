-- Domaines de compétences, dans l'ordre choisi dans Réglages. Aucun au départ : Harold écrit les siens.
create table skill_domain (
    id       uuid    primary key,
    name_fr  text    not null,
    name_en  text    not null,
    position integer not null
);

-- Compétences (R-21). Sans brouillon : ce qui est enregistré est sur le site.
create table skill (
    id        uuid    primary key,
    domain_id uuid    not null references skill_domain,
    name_fr   text    not null,
    name_en   text    not null,
    position  integer not null
);

-- Les projets où une compétence a servi. Le lien reste quand le projet quitte le site : il revient avec lui.
create table skill_project (
    skill_id   uuid not null references skill on delete cascade,
    project_id uuid not null references project on delete cascade,
    primary key (skill_id, project_id)
);

-- Expériences et formations (A-03, V-11). Hors ligne, ce sont des brouillons.
create table milestone (
    id             uuid        primary key,
    kind           text        not null,
    title_fr       text        not null,
    title_en       text        not null,
    description_fr text        not null,
    description_en text        not null,
    organisation   text        not null,
    city           text        not null,
    -- « 2026-05 », ou rien. Sans fin, c'est en cours.
    start_month    text        not null,
    end_month      text        not null,
    online         boolean     not null,
    created_at     timestamptz not null
);

-- Textes des pages. Le brouillon et la copie en ligne sont à part, comme pour un projet (R-19).
create table page_text (
    page       text        primary key,
    draft      jsonb       not null,
    published  jsonb,
    version    integer     not null,
    changed_at timestamptz not null
);

-- Coordonnées du pied de page, et nom complet pour Google. Une ligne absente n'est pas encore écrite.
create table site_setting (
    name  text primary key,
    value text not null
);

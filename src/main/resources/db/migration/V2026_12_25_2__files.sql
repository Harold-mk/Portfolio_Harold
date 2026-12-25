-- Images et CV. Le contenu des fichiers est dans un dossier à part (SEC-17), la base ne garde que leur nom et leur taille.

create table image (
    id             uuid primary key,
    -- Le nom d'origine sert à retrouver une image dans l'administration. Il ne sert jamais à la ranger.
    name           text        not null,
    file           text        not null unique,
    width          integer     not null,
    height         integer     not null,
    weight         bigint      not null,
    -- La même image avec ses textes en anglais, facultative.
    english_file   text        unique,
    english_width  integer,
    english_height integer,
    description_fr text        not null default '',
    description_en text        not null default '',
    created_at     timestamptz not null,
    changed_at     timestamptz not null,
    check ((english_file is null) = (english_width is null) and (english_file is null) = (english_height is null))
);
comment on column image.file is 'Nom choisi par le site. Chaque taille le complète par sa largeur';

-- A-05 : un seul CV. Le nouveau remplace l'ancien.
create table cv (
    id       smallint primary key default 1 check (id = 1),
    name     text        not null,
    file     text        not null unique,
    weight   bigint      not null,
    added_at timestamptz not null
);

-- R-23 : le contenu concerné par une action, en plus de l'appareil.
alter table journal add column subject text;

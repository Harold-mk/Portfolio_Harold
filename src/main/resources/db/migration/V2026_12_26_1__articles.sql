-- Étiquettes du blog, en français comme les articles (B-03). Les cinq premières viennent des maquettes : Harold les change dans Réglages.
create table tag (
    id       uuid    primary key,
    name     text    not null,
    drawing  text    not null,
    position integer not null
);

insert into tag (id, name, drawing, position) values
    (gen_random_uuid(), 'Machine Learning', 'LEARNING', 1),
    (gen_random_uuid(), 'Intelligence artificielle', 'INTELLIGENCE', 2),
    (gen_random_uuid(), 'Finance', 'FINANCE', 3),
    (gen_random_uuid(), 'Actualité', 'NEWS', 4),
    (gen_random_uuid(), 'Astuces', 'TIPS', 5);

-- Articles (A-04, U-10). Le brouillon et la copie en ligne sont à part : elle seule est visible (R-19).
create table article (
    id           uuid        primary key,
    draft        jsonb       not null,
    published    jsonb,
    -- La même dans les deux langues. Fixée à la première mise en ligne, elle ne change plus : un lien envoyé marche toujours.
    slug         text        unique,
    -- La première mise en ligne. Elle reste quand l'article est retiré puis remis.
    published_at timestamptz,
    -- Augmente à chaque enregistrement : un appareil n'écrase pas le travail d'un autre.
    version      integer     not null default 1,
    created_at   timestamptz not null,
    changed_at   timestamptz not null
);

-- L'article qu'ouvre une compétence de « Mes connaissances » (R-21). Un article supprimé emporte son lien, jamais la compétence.
alter table skill add column article_id uuid references article on delete set null;

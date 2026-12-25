-- Catégories des projets (R-18). Les quatre premières sont celles des spécifications : Harold les change dans Réglages.
create table category (
    id       uuid    primary key,
    name_fr  text    not null,
    name_en  text    not null,
    formula  text    not null default '',
    drawing  text    not null,
    position integer not null
);

insert into category (id, name_fr, name_en, formula, drawing, position) values
    (gen_random_uuid(), 'Machine Learning', 'Machine learning', 'min Σ(y − ŷ)²', 'LEARNING', 1),
    (gen_random_uuid(), 'Intelligence artificielle', 'Artificial intelligence', 'σ(Wx + b)', 'INTELLIGENCE', 2),
    (gen_random_uuid(), 'Développement', 'Development', 'O(n log n)', 'DEVELOPMENT', 3),
    (gen_random_uuid(), 'Finance', 'Finance', 'max(S − K, 0)', 'FINANCE', 4);

-- Projets (A-03, U-10). Le brouillon et la copie en ligne sont à part : elle seule est visible (R-19).
create table project (
    id           uuid        primary key,
    draft        jsonb       not null,
    published    jsonb,
    -- Fixées à la première mise en ligne, elles ne changent plus : un lien envoyé marche toujours.
    slug_fr      text        unique,
    slug_en      text        unique,
    -- La place sur l'accueil, de 1 à 3, et celle qui attend la prochaine mise en ligne. Zéro veut dire « aucune ».
    home_place   integer     not null default 0 check (home_place between 0 and 3),
    home_choice  integer     check (home_choice between 0 and 3),
    -- Augmente à chaque enregistrement : un appareil n'écrase pas le travail d'un autre.
    version      integer     not null default 1,
    created_at   timestamptz not null,
    changed_at   timestamptz not null
);

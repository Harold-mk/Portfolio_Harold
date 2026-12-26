-- Q-05 : le plan du site donne à Google la date du dernier changement de chaque page en ligne.
-- L'empreinte dit si le contenu a vraiment changé : une nouvelle version du site, seule, ne change aucune date.
create table page_change (
    path        text primary key,
    fingerprint text        not null,
    changed_at  timestamptz not null
);

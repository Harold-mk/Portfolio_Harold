-- Une ligne par copie arrivée à l'extérieur (U-15). Le conteneur de sauvegarde l'écrit, Réglages la montre.
create table backup_copy (
    id          bigint generated always as identity primary key,
    finished_at timestamptz not null,
    -- Le poids du fichier chiffré, en octets.
    weight      bigint      not null
);
create index on backup_copy (finished_at desc);

-- SEC-32 : l'administration a été fermée, par la commande ou par une restauration. Un nouvel accès la rouvre.
alter table administrator add column closed_at timestamptz;

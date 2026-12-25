-- R-08 : ce nombre augmente à chaque changement visible sur le site. Les pages préparées à l'avance suivent aussi
-- ce que fait une commande lancée à part, qui n'a pas la même mémoire que le site.
create table site_change (
    number bigint not null
);
insert into site_change (number) values (0);

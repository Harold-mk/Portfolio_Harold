-- SEC-22 : le compte des sauvegardes note la fin d'une copie, et rien d'autre. Lancé à chaque démarrage du site : une restauration
-- ne remet pas ce droit. Les tests Java ont leur propre base, sans ce compte.
do $$
begin
    if exists (select from pg_roles where rolname = 'backup') then
        grant insert on backup_copy to backup;
    end if;
end $$;

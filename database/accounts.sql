-- SEC-22 : les comptes d'une base. Relancé à chaque démarrage, avant que la base réponde au réseau : chaque étape peut se refaire.
-- « owner » travaille dans les tables et les met à jour. Les autres comptes n'ont que les droits qu'on leur donne.
begin;

select format('create role %I login', name)
  from unnest(string_to_array(:'accounts', ' ')) as name
 where not exists (select from pg_roles where rolname = name) \gexec

-- Le compte des sauvegardes lit tout, et n'écrit rien d'autre que la fin d'une copie (db/migration/afterMigrate.sql).
grant pg_read_all_data to backup;

alter schema public owner to :"owner";
-- Umami ajoute une extension à sa base. PostgreSQL n'accepte ainsi que celles qu'il sait sans danger.
select format('grant create on database %I to %I', current_database(), :'owner') \gexec

-- Dans une base créée avant ces comptes, tout appartient encore au compte qui a tous les droits.
select format('alter %s %s owner to %I', kind, name, :'owner')
  from (select case relkind when 'v' then 'view' when 'm' then 'materialized view' when 'S' then 'sequence' else 'table' end as kind,
               oid::regclass::text as name, relowner as owner, oid, 'pg_class'::regclass as catalog
          from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'S')
        union all
        select 'routine', oid::regprocedure::text, proowner, oid, 'pg_proc'::regclass
          from pg_proc where pronamespace = 'public'::regnamespace
        union all
        select 'type', oid::regtype::text, typowner, oid, 'pg_type'::regclass
          from pg_type where typnamespace = 'public'::regnamespace and typtype in ('e', 'd', 'r')) as objects
 where pg_get_userbyid(owner) <> :'owner'
   -- Ce qui dépend d'une table ou d'une extension la suit.
   and not exists (select from pg_depend where classid = catalog and objid = objects.oid and deptype in ('a', 'i', 'e')) \gexec

commit;

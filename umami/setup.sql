-- Ce que le projet ajoute à la base d'Umami. Lancé à chaque démarrage, après les mises à jour d'Umami : chaque étape peut se refaire.

-- étape 1 : R-24, un visiteur n'est qu'un pays. Umami tire aussi la région et la ville de l'adresse : la base les efface avant de les écrire.
create or replace function keep_only_country() returns trigger language plpgsql as $$
begin
    new.browser := null;
    new.os := null;
    new.device := null;
    new.screen := null;
    new.language := null;
    new.region := null;
    new.city := null;
    new.distinct_id := null;
    return new;
end $$

-- étape 2
create or replace trigger keep_only_country before insert or update on session for each row execute function keep_only_country()

-- étape 3 : R-24, une page vue n'est qu'une page et un site d'origine. Le reste d'une adresse peut porter un nom ou une recherche.
create or replace function keep_only_page() returns trigger language plpgsql as $$
begin
    new.url_query := null;
    new.referrer_path := null;
    new.referrer_query := null;
    new.page_title := null;
    return new;
end $$

-- étape 4
create or replace trigger keep_only_page before insert or update on website_event for each row execute function keep_only_page()

-- étape 5 : personne ne se connecte à Umami. Ce mot de passe n'en est pas un : aucun essai ne peut réussir.
update "user" set password = 'aucun' where password <> 'aucun'

-- étape 6 : le site mesuré. Son numéro est aussi dans le code du site.
insert into website (website_id, name, domain, user_id, created_at)
select '6d2f0f3c-7c7e-4a53-9f0e-2f1f5d2b8a10', 'Harold', 'site', user_id, now() from "user" where username = 'admin'
on conflict (website_id) do nothing

-- étape 7 : son tableau de bord, en lecture seule. Son adresse n'est pas un secret : Caddy demande au site avant de l'ouvrir (SEC-19).
insert into share (share_id, entity_id, name, share_type, slug, parameters, created_at)
values ('0b8a7c52-31c5-4b0e-8a55-3c1f7a0c9d21', '6d2f0f3c-7c7e-4a53-9f0e-2f1f5d2b8a10', 'Visites', 1, 'visites', '{"overview": true, "events": true}', now())
on conflict (share_id) do nothing

-- étape 8 : R-26, le site efface les visites après 25 mois. Il n'a pas d'autre droit.
do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'site') then
        create role site login;
    end if;
end $$

-- étape 9
grant select, delete on website_event, session to site

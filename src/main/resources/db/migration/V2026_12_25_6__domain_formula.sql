-- Une formule facultative par domaine de compétences, écrite à la main devant son nom sur l'accueil.
alter table skill_domain add column formula text not null default '';

-- Un contenu inventé, avec au moins une ligne dans chaque table que Harold ou un visiteur remplit.
insert into administrator (email, password_hash, password_changed_at, app_key, app_linked_at, last_code_step, session_stamp)
values ('essai@example.com', 'aucun', now(), '\x00', now(), 1, gen_random_uuid());
insert into backup_code (code_hash) values ('aucun'), ('aucun aussi');
insert into known_device (id, token_digest, name, recognized_until) values (gen_random_uuid(), '\x01', 'Firefox sur Linux', now() + interval '30 days');

insert into image (id, name, file, width, height, weight, description_fr, description_en, created_at, changed_at)
values ('00000000-0000-4000-8000-000000000001', 'essai.webp', repeat('a', 32), :width, :height, 1000, 'Une image d’essai.', 'A trial image.', now(), now());
insert into cv (name, file, weight, added_at) values ('CV d’essai.pdf', repeat('b', 32) || '.pdf', 20, now());

insert into project (id, draft, published, slug_fr, slug_en, home_place, created_at, changed_at)
select '00000000-0000-4000-8000-000000000002', content, content, 'projet-invente', 'invented-project', 1, now(), now()
from (select jsonb_build_object('title', '{"fr": "Projet inventé", "en": "Invented project"}'::jsonb, 'phrase', '{"fr": "Une phrase\nsur deux lignes, avec \\. et \t.", "en": "A sentence."}'::jsonb,
        'categories', jsonb_build_array((select id from category where position = 1)), 'month', '2026-10', 'image', '00000000-0000-4000-8000-000000000001') as content) as invented;
insert into article (id, draft, published, slug, published_at, created_at, changed_at)
select '00000000-0000-4000-8000-000000000003', content, content, 'article-invente', now(), now(), now()
from (select jsonb_build_object('title', 'Article inventé', 'phrase', 'Une phrase inventée.', 'tags', jsonb_build_array((select id from tag where position = 1)),
        'cover', '00000000-0000-4000-8000-000000000001', 'blocks', '[{"kind": "PARAGRAPH", "html": "Un paragraphe inventé."}]'::jsonb) as content) as invented;

insert into skill_domain (id, name_fr, name_en, position) values ('00000000-0000-4000-8000-000000000004', 'Domaine inventé', 'Invented field', 1);
insert into skill (id, domain_id, name_fr, name_en, position, article_id)
values ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000004', 'Compétence inventée', 'Invented skill', 1, '00000000-0000-4000-8000-000000000003');
insert into skill_project values ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000002');
insert into milestone values (gen_random_uuid(), 'INTERNSHIP', 'Stage inventé', 'Invented internship', 'Une ligne.', 'A line.', 'Entreprise inventée', 'Lyon', '2026-05', '', true, now());

insert into message (id, received_at, erase_at, language, name, email, company, subject, body, sending)
select gen_random_uuid(), now(), now() + interval '12 months', 'fr', 'Personne ' || n, 'personne@example.com', '', 'Une question', E'Bonjour,\n\\.\nUn message inventé.', sha256(n::text::bytea)
from generate_series(1, 40) as n;
insert into contact_sending values ('\x02', now());
insert into contact_acknowledgement values ('\x03', now());

-- Ce qui attendait de partir au moment de la copie, et ne doit jamais repartir.
insert into outgoing_email (recipient, subject, paragraphs, created_at, next_attempt_at) values ('essai@example.com', 'Ancien e-mail', '{"Trop tard."}', now(), now() + interval '1 day');
insert into alert_digest (kind, recipient, ends_at, repeats, attempts, first_at, last_at) values ('WRONG_CODE', 'essai@example.com', now() + interval '1 day', 2, 2, now(), now());
insert into message_digest (recipient, ends_at, alerts, repeats, first_at, last_at) values ('essai@example.com', now() + interval '1 day', 20, 2, now(), now());
insert into access_link (token_digest, expires_at) values ('\x04', now() + interval '1 day');
insert into site_setting values ('FULL_NAME', 'Nom Inventé') on conflict do nothing;
update site_change set number = number + 1;

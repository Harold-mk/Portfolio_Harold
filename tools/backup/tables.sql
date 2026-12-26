-- Pour chaque table : son nom, son nombre de lignes, et l'empreinte de tout ce qu'elles contiennent.
select format('select %L, count(*) || '' '' || md5(coalesce(string_agg(t::text, ''|'' order by t::text), '''')) from %I t', tablename, tablename)
from pg_tables where schemaname = 'public' order by tablename \gexec

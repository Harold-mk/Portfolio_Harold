// U-15, V-05, SEC-23 : une copie chiffrée d'un site redonne le même site ailleurs, et elle seule avec la clé de Harold.
//   docker compose build, puis node --test tools/backup/
// Deux sites jetables servent à l'essai : « avant », qui est copié, et « après », vide. Celui de Harold n'est pas touché.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const root = resolve(import.meta.dirname, "../..");
const OUTSIDE = "portfolio-restore-outside";
const IMAGE = "a".repeat(32);
/** Plusieurs commandes sans lien entre elles avancent en même temps. */
const together = promisify(execFile);

function docker(args, { input, refused = false } = {}) {
  const run = spawnSync("docker", args, { cwd: root, input, encoding: "utf8", maxBuffer: 2 ** 28, env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
  if (refused ? run.status === 0 : run.status !== 0) throw new Error(`docker ${args.slice(0, 12).join(" ")} : ${(run.stdout + run.stderr).slice(-1500)}`);
  return refused ? run.stdout + run.stderr : run.stdout;
}

function site(name) {
  const project = ["compose", "-p", `portfolio-restore-${name}`, "-f", "compose.yaml", "-f", "tools/backup/compose.yaml"];
  const compose = (args, options) => docker([...project, ...args], options);
  const psql = (service, user, args, options) => compose(["exec", "-T", service, "psql", "-U", user, "-d", user, "-v", "ON_ERROR_STOP=1", "-At", ...args], options);
  return {
    project,
    compose,
    sql: (query) => psql("database", "portfolio", ["-c", query]).trim(),
    script: (text, ...values) => psql("database", "portfolio", [...values.flatMap((value) => ["-v", value]), "-f", "-"], { input: text }),
    visits: (query) => psql("visits-database", "umami", ["-c", query]).trim(),
    page: (path) => compose(["exec", "-T", "proxy", "wget", "-q", "-O", "-", `http://localhost:8080${path}`]),
    contents(service, user) {
      const lines = psql(service, user, ["-f", "-"], { input: readFileSync(join(import.meta.dirname, "tables.sql")) });
      return Object.fromEntries(lines.trim().split("\n").map((line) => line.split("|")));
    },
    files: () => compose(["run", "--rm", "-T", "--no-deps", "--entrypoint", "sh", "restore", "-c", "cd /files && find . -type f | sort | xargs sha256sum"]),
    restore: (copy, key, options) => compose(["run", "--rm", "-T", "restore", ...(copy ? [copy] : [])], { input: `${key ?? ""}\n`, ...options }),
  };
}

const former = site("avant");
const fresh = site("apres");
let key;
let copy;

function clean() {
  for (const { compose } of [former, fresh]) compose(["--profile", "tools", "down", "--volumes", "--remove-orphans", "--timeout", "2"]);
  spawnSync("docker", ["volume", "rm", "-f", OUTSIDE]);
}

async function until(what, question, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  while (!question()) {
    if (Date.now() > end) throw new Error(`Toujours pas : ${what}`);
    await new Promise((done) => setTimeout(done, 500));
  }
}

/** Fait comme Harold : lit la clé à l'écran, la range, puis la recolle. */
function createKey() {
  return new Promise((done, failed) => {
    const command = spawn("docker", [...former.project, "exec", "-T", "backup", "create-key"], { cwd: root });
    let screen = "";
    let found;
    command.stdout.on("data", (text) => {
      screen += text;
      const shown = /AGE-SECRET-KEY-\S+/.exec(screen)?.[0];
      if (shown && screen.includes("Collez ici") && !found) {
        found = shown;
        command.stdin.end(`${shown}\n`);
      }
    });
    command.on("close", (code) => (code === 0 ? done(found) : failed(new Error(screen))));
  });
}

/** Une demande que la base ou le conteneur doit refuser. @returns la raison donnée */
const refusal = (compose, service, command) => compose(["exec", "-T", service, "sh", "-c", command], { refused: true });

before(async () => {
  clean();
  docker(["volume", "create", OUTSIDE]);
  await Promise.all([
    together("docker", [...former.project, "up", "--detach", "--wait"], { cwd: root }),
    together("docker", [...fresh.project, "up", "--detach", "--wait", "database", "visits-database", "storage"], { cwd: root }),
  ]);
});
after(clean);

test("SEC-23 : Harold crée sa clé, elle tient sur une ligne, et le site n'en garde rien", async () => {
  assert.match(former.compose(["exec", "-T", "backup", "make-copy"], { refused: true }), /aucune clé/);
  // Une clé mal rangée est refusée : rien ne change.
  assert.match(former.compose(["exec", "-T", "backup", "create-key"], { input: "AGE-SECRET-KEY-FAUSSE\n", refused: true }), /Rien n'a changé/);
  assert.match(former.compose(["exec", "-T", "backup", "make-copy"], { refused: true }), /aucune clé/);

  key = await createKey();
  assert.ok(key.length < 80, `${key.length} signes`);
  assert.match(former.compose(["exec", "-T", "backup", "create-key"], { refused: true }), /existe déjà/);
});

test("U-15 : une copie part d'elle-même au démarrage, puis à 3 h 30 de Paris", async () => {
  // Ce site n'a encore ni image, ni CV : sa copie part quand même.
  await until("la première copie", () => former.sql("select count(*) from backup_copy") === "1", 20);
  const lastNight = (now) => new Date(1000 * Number(former.compose(["exec", "-T", "backup", "last-night", String(Date.parse(now) / 1000)]))).toISOString();
  assert.equal(lastNight("2026-12-26T02:29:00Z"), "2026-12-25T02:30:00.000Z");
  assert.equal(lastNight("2026-12-26T02:30:00Z"), "2026-12-26T02:30:00.000Z");
  // Les deux nuits où l'heure change, puis la veille vue juste après minuit.
  assert.equal(lastNight("2027-03-28T12:00:00Z"), "2027-03-28T01:30:00.000Z");
  assert.equal(lastNight("2027-03-28T22:10:00Z"), "2027-03-28T01:30:00.000Z");
  assert.equal(lastNight("2026-10-25T23:10:00Z"), "2026-10-25T02:30:00.000Z");
});

test("V-05 : une copie faite pendant que des messages arrivent est entière, et part à l'extérieur", async () => {
  former.compose(["run", "--rm", "-T", "load-texts"]);
  const picture = readFileSync(join(root, "admin-ui/src/portrait.webp"));
  // Un WebP donne sa largeur et sa hauteur, moins un, à cet endroit.
  const [width, height] = [picture.readUIntLE(24, 3) + 1, picture.readUIntLE(27, 3) + 1];
  former.script(readFileSync(join(import.meta.dirname, "invented.sql"), "utf8"), `width=${width}`, `height=${height}`);
  for (const [name, content] of [[`${IMAGE}-${width}.webp`, picture], [`${"b".repeat(32)}.pdf`, "%PDF-1.7 inventé"]]) {
    former.compose(["exec", "-T", "site", "sh", "-c", `cat > /files/${name} && chmod 600 /files/${name}`], { input: content });
  }
  await until("la page du projet inventé", () => former.page("/fr").includes("Projet inventé"), 20);
  former.compose(["exec", "-T", "site", "wget", "-q", "-O", "-", "--header", "Origin: http://localhost:8080", "--header", "User-Agent: Mozilla/5.0 Firefox/140.0",
    "--header", "X-Forwarded-For: 82.64.10.42", "--post-data", "page=/fr&from=exemple.fr", "http://localhost:8080/visits"]);
  await until("la visite", () => former.visits("select count(*) from website_event") === "1");

  const arrivals = spawn("docker", [...former.project, "exec", "-T", "database", "psql", "-q", "-U", "portfolio", "-d", "portfolio", "-c", `do $$ begin
    for n in 41..1000 loop
      insert into message (id, received_at, erase_at, language, name, email, company, subject, body, sending)
      values (gen_random_uuid(), now(), now() + interval '1 year', 'fr', 'Personne ' || n, 'personne@example.com', '', 'Une question', 'Pendant la copie', sha256(n::text::bytea));
      commit;
      perform pg_sleep(0.01);
    end loop; end $$`]);
  const arrived = new Promise((done) => arrivals.on("close", done));
  await until("l'arrivée des messages", () => Number(former.sql("select count(*) from message")) > 60);
  copy = /site-\S+\.age/.exec(former.compose(["exec", "-T", "backup", "make-copy"]))[0];
  assert.ok(Number(former.sql("select count(*) from message")) < 1000, "les messages arrivaient encore à la fin de la copie");
  await arrived;

  assert.equal(former.sql("select count(*) from backup_copy"), "2");
  const outside = former.compose(["exec", "-T", "storage", "sh", "-c", `sha256sum < /outside/site/${copy}`]);
  // Le stockage ne travaille pas au nom de l'administrateur : ses fichiers sont au compte « site ».
  assert.equal(former.compose(["exec", "-T", "storage", "stat", "-c", "%U", `/outside/site/${copy}`]).trim(), "site");
  assert.equal(former.compose(["exec", "-T", "backup", "sh", "-c", `sha256sum < /backups/${copy}`]), outside);
  assert.equal(former.compose(["exec", "-T", "storage", "head", "-c", "21", `/outside/site/${copy}`]), "age-encryption.org/v1");
});

test("SEC-22 : le site, Umami et les sauvegardes n'ont dans les bases que les droits utiles", () => {
  const bases = { site: "database:5432/portfolio", visits: "visits-database:5432/umami" };
  const as = (account, base, query) => refusal(former.compose, "backup", `psql -v ON_ERROR_STOP=1 -d postgresql://${account}@${base} -c "${query}"`);
  // Le compte qui a tous les droits n'entre pas par le réseau.
  assert.match(as("portfolio", bases.site, "select 1"), /pg_hba.conf rejects connection/);
  assert.match(as("umami", bases.visits, "select 1"), /pg_hba.conf rejects connection/);
  for (const [account, base] of Object.entries(bases)) {
    assert.match(as(account, base, "create role intrus"), /permission denied to create role/);
    assert.match(as(account, base, "create database intrus"), /permission denied to create database/);
    assert.match(as(account, base, "copy (select 1) to program 'id'"), /permission denied to COPY to or from an external program/);
    assert.match(as(account, base, "select pg_read_file('/etc/passwd')"), /permission denied for function pg_read_file/);
    assert.match(as("backup", base, "create table intrus ()"), /permission denied for schema public/);
  }
  for (const query of ["delete from message", "update administrator set closed_at = null", "insert into access_link default values", "delete from backup_copy"]) {
    assert.match(as("backup", bases.site, query), /permission denied for table/, query);
  }
  assert.match(as("backup", bases.visits, "delete from website_event"), /permission denied for table/);
  assert.match(as("site", bases.visits, "insert into website_event default values"), /permission denied for table/);
  assert.match(as("site", bases.visits, "select * from website"), /permission denied for table/);
});

test("SEC-22 : les conteneurs n'écrivent que dans leurs dossiers, et ne peuvent gagner aucun droit", async () => {
  for (const path of ["/app/intrus", "/etc/intrus", "/usr/local/bin/intrus", "/home/intrus", "/var/intrus"]) {
    assert.match(refusal(former.compose, "site", `echo x > ${path}`), /Read-only file system/, path);
  }
  former.compose(["exec", "-T", "site", "sh", "-c", "for folder in /files /keys /tmp; do touch $folder/essai.tmp && rm $folder/essai.tmp; done"]);
  await Promise.all(["site", "database", "visits-database", "umami", "proxy", "backup", "mail"].map(async (service) => {
    const { stdout } = await together("docker", [...former.project, "exec", "-T", service, "sh", "-c", "grep -E '^(CapBnd|NoNewPrivs)' /proc/1/status"], { cwd: root });
    assert.match(stdout, /CapBnd:\s+0{16}\s+NoNewPrivs:\s+1/, service);
  }));
});

test("La même clé ferme un dossier privé, et le rouvre à l'identique", () => {
  const private_ = (args, options) => former.compose(["run", "--rm", "-T", "private-copy", ...args], options);
  const name = /prive-\S+\.age/.exec(private_([]))[0];
  assert.match(private_(["open", name], { input: `${key.slice(0, -1)}\n`, refused: true }), /cette clé n'ouvre pas ce fichier/);
  private_(["open", name], { input: `${key}\n` });
  former.compose(["run", "--rm", "-T", "--entrypoint", "diff", "private-copy", "-r", "/folder", `/outside/prive/${name.replace(".age", "")}`]);
});

test("SEC-23 : la clé qui ouvre n'est nulle part dans les conteneurs, ni dans leurs journaux", async () => {
  await Promise.all(["site", "backup", "storage", "umami", "proxy", "mail", "database"].map(async (service) => {
    const { stdout: found } = await together("docker", [...former.project, "exec", "-T", service, "sh", "-c",
      // Écrit ainsi, le texte cherché ne se trouve pas lui-même.
      "grep -rlF AGE-SECRET-''KEY /backups /outside /files /keys /data /tmp /var/lib/postgresql 2>/dev/null; cat /proc/[0-9]*/environ /proc/[0-9]*/cmdline 2>/dev/null | grep -c AGE-SECRET-KE[Y]; true"]);
    assert.equal(found.trim(), "0", service);
  }));
  assert.ok(!former.compose(["logs"]).includes("AGE-SECRET-KEY"));
  assert.ok(!docker(["inspect", ...former.compose(["ps", "-q"]).trim().split("\n")]).includes("AGE-SECRET-KEY"));
});

test("Le site garde les sept dernières copies, et une panne du stockage n'en fait perdre aucune", () => {
  const here = () => former.compose(["exec", "-T", "backup", "sh", "-c", "ls /backups"]).trim().split("\n");
  former.compose(["exec", "-T", "backup", "sh", "-c", "for day in 1 2 3 4 5 6 7 8; do echo ancienne > /backups/site-2020-01-0$day-033000.age; done"]);
  former.compose(["stop", "storage"]);
  for (let time = 0; time < 2; time++) assert.match(former.compose(["exec", "-T", "backup", "make-copy"], { refused: true }), /envoi à l'extérieur a échoué/);
  assert.equal(here().filter((name) => name.endsWith(".unsent")).length, 1);
  assert.equal(here().filter((name) => name.startsWith("site-2020")).length, 8);
  assert.equal(former.sql("select count(*) from backup_copy"), "2");
  former.compose(["up", "--detach", "--wait", "storage"]);
  former.compose(["exec", "-T", "backup", "make-copy"]);
  assert.equal(here().filter((name) => name.endsWith(".age")).length, 7);
  assert.ok(here().includes(copy));
  assert.ok(!here().some((name) => name.endsWith(".unsent")));
});

test("Restauration : une autre clé, une copie abîmée ou une copie inconnue sont refusées, et le site vide le reste", async () => {
  assert.match(fresh.restore(null), new RegExp(copy));
  const other = fresh.compose(["run", "--rm", "-T", "--entrypoint", "age-keygen", "restore"]).match(/AGE-SECRET-KEY-\S+/)[0];
  assert.match(fresh.restore(copy, other, { refused: true }), /cette clé n'ouvre pas cette copie/);
  assert.match(fresh.restore(copy, "", { refused: true }), /il faut votre clé/);
  assert.match(fresh.restore("site-2020-02-02-033000.age", key, { refused: true }), /n'existe ni ici, ni à l'extérieur/);
  assert.match(fresh.restore("../recipient", key, { refused: true }), /pas valable/);
  // Un site vide, mais en marche : il écrirait pendant la restauration.
  const running = spawn("docker", [...fresh.project, "exec", "-T", "database", "psql", "-U", "portfolio", "-d", "portfolio", "-c", "select pg_sleep(60)"]);
  await until("la connexion du site", () => fresh.sql("select count(*) from pg_stat_activity where query like 'select pg_sleep%'") === "1");
  assert.match(fresh.restore(copy, key, { refused: true }), /le site est en marche/);
  fresh.sql("select pg_terminate_backend(pid) from pg_stat_activity where query like 'select pg_sleep%'");
  running.kill();
  // Un seul octet changé, au milieu du fichier.
  fresh.compose(["run", "--rm", "-T", "--entrypoint", "sh", "restore", "-c",
    `cd /backups && cp ${copy} abimee.age && size=$(stat -c %s abimee.age) && printf X | dd of=abimee.age bs=1 seek=$((size / 2)) conv=notrunc 2>/dev/null`]);
  assert.match(fresh.restore("abimee.age", key, { refused: true }), /ce fichier est abîmé/);
  assert.equal(fresh.sql("select count(*) from pg_tables where schemaname = 'public'"), "0");
});

test("Restauration : chaque table, chaque fichier et chaque page reviennent, sans aucun ancien e-mail", () => {
  assert.match(fresh.restore(copy, key), /Le site est restauré : \d+ tables et [1-9]\d* fichiers[^]+gardez-le dans ces deux commandes/);

  const expected = former.contents("database", "portfolio");
  const restored = fresh.contents("database", "portfolio");
  assert.deepEqual(Object.keys(restored), Object.keys(expected));
  const changed = Object.keys(expected).filter((table) => expected[table] !== restored[table]);
  // Le reste est identique, ligne par ligne. Ces tables-ci ont changé après la copie, ou sont vidées exprès.
  assert.deepEqual(changed.sort(), ["access_link", "administrator", "alert_digest", "backup_copy", "known_device", "message", "message_digest", "outgoing_email"]);
  for (const table of ["access_link", "alert_digest", "known_device", "message_digest", "outgoing_email"]) {
    assert.match(expected[table], /^[1-9]/, table);
    assert.match(restored[table], /^0 /, table);
  }
  // Les messages arrivés avant l'instant de la copie y sont tous, sans trou.
  const [messages, last] = fresh.sql("select count(*) || ' ' || max(substr(name, 10)::int) from message").split(" ");
  assert.equal(messages, last);
  assert.ok(Number(messages) > 60);
  assert.equal(fresh.sql("select email || ' ' || (closed_at is not null) from administrator"), "essai@example.com true");
  assert.equal(fresh.sql("select count(*) from backup_copy"), "1");
  assert.deepEqual(fresh.contents("visits-database", "umami"), former.contents("visits-database", "umami"));

  assert.equal(fresh.files(), former.files());

  fresh.compose(["up", "--detach", "--wait"]);
  for (const path of ["/fr", "/en", "/fr/a-propos", "/en/work", "/fr/realisations/projet-invente", "/en/work/invented-project", "/fr/blog", "/fr/blog/article-invente", "/fr/mentions-legales", "/sitemap.xml"]) {
    assert.equal(fresh.page(path), former.page(path), path);
  }
  assert.ok(fresh.page("/fr/realisations/projet-invente").includes(IMAGE));
  // La restauration ne remet aucun droit : le site rend le sien au compte des sauvegardes en démarrant.
  assert.match(fresh.compose(["exec", "-T", "backup", "make-copy"]), /Copie réussie/);
  assert.match(fresh.compose(["exec", "-T", "mail", "wget", "-q", "-O", "-", "http://localhost:8025/api/v1/messages"]), /"total":\s*0/);
});

test("SEC-32 : la commande du serveur ferme l'administration, et le lien d'accès marche toujours", async () => {
  await Promise.all([
    together("docker", [...former.project, "exec", "-T", "site", "close-administration"], { cwd: root }).then(({ stdout }) => assert.match(stdout, /L'administration est fermée/)),
    // Sur le site restauré : la clé du serveur a changé, Harold refait son accès.
    together("docker", [...fresh.project, "exec", "-T", "site", "access-link"], { cwd: root }).then(({ stdout }) => assert.match(stdout, /admin\.localhost/)),
  ]);
  assert.equal(former.sql("select closed_at is not null from administrator"), "t");
  assert.equal(former.sql("select count(*) from access_link"), "0");
});

test("Erreur de manipulation : une restauration n'écrase jamais un site qui a un contenu", () => {
  const whole = fresh.contents("database", "portfolio");
  assert.match(fresh.restore(copy, key, { refused: true }), /ce site a déjà un contenu/);
  assert.deepEqual(fresh.contents("database", "portfolio"), whole);
});

test("SEC-22 : une base créée avant ces comptes passe entière à son propriétaire, même après un arrêt brutal", () => {
  const others = "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm', 'S') and relowner = 10";
  former.compose(["stop", "site", "backup", "umami"]);
  for (const [service, base, ask] of [["database", "portfolio", former.sql], ["visits-database", "umami", former.visits]]) {
    // Comme avant la version du 27/12/2026 : tout est au compte qui a tous les droits.
    ask(`do $$ declare t text; begin for t in select oid::regclass from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' loop execute format('alter table %s owner to ${base}', t); end loop; end $$`);
    assert.ok(Number(ask(others)) > 10);
    former.compose(["kill", "--signal", "KILL", service]);
  }
  former.compose(["up", "--detach", "--wait"]);
  assert.equal(former.sql(others), "0");
  assert.equal(former.visits(others), "0");
  assert.ok(former.page("/fr").includes("Projet inventé"));
  // Cette version-ci sait encore noter une copie.
  former.compose(["exec", "-T", "backup", "make-copy"]);
});

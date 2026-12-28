// Phase 5 : les vrais scripts préparent un faux serveur, y installent le site, puis des visiteurs l'examinent de l'extérieur.
//   docker compose build, puis node --test tools/server/
// Rien ne sort de l'ordinateur : de faux services portent les noms de Resend, Cloudflare et Better Stack.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const REGISTRY = "localhost:5000/portfolio";
const [FIRST, SECOND, BROKEN] = ["1", "2", "3"].map((digit) => digit.repeat(40));
// Des clés inventées, à la forme des vraies.
const ACCOUNT = "a".repeat(32);
const ACCESS = ["b".repeat(32), "c".repeat(64)];
const MAIL_KEY = `re_${"d".repeat(20)}`;
const SIGNAL = "/api/v1/heartbeat/essai";
const HOSTS = ["portfolio.test", "www.portfolio.test", "admin.portfolio.test", "mesures.portfolio.test"];
const env = { ...process.env, MSYS_NO_PATHCONV: "1", ACCOUNT, MAIL_KEY, OUTSIDE_ACCESS: ACCESS.join() };

/** Lance un programme. Avec « refused », il doit échouer, et sa raison est rendue. */
function run(program, args, { input = "", refused = false } = {}) {
  return new Promise((done, failed) => {
    const command = execFile(program, args, { cwd: root, env, maxBuffer: 2 ** 28 }, (error, stdout, stderr) => {
      if (refused ? !error : error) failed(new Error(`${program} ${args.slice(0, 14).join(" ")} : ${(stdout + stderr).slice(-2500)}`));
      else done(refused ? stdout + stderr : stdout);
    });
    // Un programme qui refuse aussitôt ne lit pas ce qu'on lui donne.
    command.stdin.on("error", () => {});
    command.stdin.end(input);
  });
}

const docker = (args, options) => run("docker", args, options);
const compose = (args, options) => docker(["compose", "-f", "tools/server/compose.yaml", ...args], options);
const shell = (machine, command, options) => compose(["exec", "-T", machine, "sh", "-c", command], options);
const server = (command, options) => shell("server", command, options);
/** Comme Harold, connecté au serveur avec le compte « ubuntu ». */
const portfolio = (args, options) => compose(["exec", "-T", "--user", "ubuntu", "server", "portfolio", ...args], options);
const inside = (service, command, options) => compose(["exec", "-T", "server", "docker", "exec", "-i", `portfolio-${service}-1`, "sh", "-c", command], options);
const sql = async (query) => (await inside("database", "psql -At -v ON_ERROR_STOP=1 -U portfolio -d portfolio", { input: query })).trim();
const visits = async (query) => (await inside("visits-database", "psql -At -v ON_ERROR_STOP=1 -U umami -d umami", { input: query })).trim();
const publish = (commit, built) => run("bash", ["server/publish", REGISTRY, commit, built]);

/** @returns le code et l'adresse où mène la réponse, puis son texte */
async function visit(url, { from = "visitor", ip = 4, more = "" } = {}) {
  const [text, status] = (await shell(from, `curl -sk -${ip} -m 20 ${more} -w '\\n@@%{http_code} %{redirect_url}' '${url}'`)).split("\n@@");
  return { status: status.trim(), text };
}

async function addresses(machine) {
  return (await shell(machine, "ip -o addr show | awk '{print $4}' | cut -d/ -f1 | grep -vE '^(127\\.|::1|fe80)'")).trim().split("\n");
}

async function until(what, question, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  while (!(await question())) {
    if (Date.now() > end) throw new Error(`Toujours pas : ${what}`);
    await new Promise((done) => setTimeout(done, 500));
  }
}

async function clean() {
  await compose(["--profile", "internet", "down", "--volumes", "--remove-orphans", "--timeout", "2"]);
  // Les noms donnés par cet essai aux images. Celles du site restent.
  const names = await docker(["images", "--format", "{{.Repository}}:{{.Tag}}", ...[REGISTRY, "trial-*", "broken-*"].flatMap((name) => ["--filter", `reference=${name}`])]);
  if (names.trim()) await docker(["image", "rm", ...names.trim().split("\n")]);
}
const SSH = "ssh -i /root/.ssh/id_ed25519 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR -o ConnectTimeout=5";
let offered;
let key;
let copy;

before(async () => {
  await clean();
  await compose(["up", "--detach", "--build"]);
  const authority = await shell("visitor", `openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 2 -subj /CN=essai -keyout /authority/key.pem -out /authority/cert.pem \
    -addext subjectAltName=DNS:smtp.resend.com,DNS:incidents.betterstack.com,DNS:${ACCOUNT}.eu.r2.cloudflarestorage.com 2> /dev/null && chmod 644 /authority/key.pem && cat /authority/cert.pem`);
  const maintenance = await shell("visitor", "ssh-keygen -q -t ed25519 -N '' -f /root/.ssh/id_ed25519 && cat /root/.ssh/id_ed25519.pub");
  await Promise.all([
    compose(["--profile", "internet", "up", "--detach", "mail", "internet", "storage"]),
    until("l'accès au serveur neuf", async () => {
      offered = await shell("visitor", `${SSH} -o BatchMode=yes ubuntu@portfolio.test true 2>&1 || true`);
      return offered.includes("Permission denied");
    }),
    (async () => {
      await publish(FIRST, "portfolio");
      // La deuxième version reconnaît les faux services. La troisième s'arrête dès son lancement.
      await Promise.all([
        ...["site", "backup"].map((service) => docker(["build", "-q", "-t", `trial-${service}`, "-f", "tools/server/trial.Dockerfile", "--build-arg", `IMAGE=portfolio-${service}`, "--build-arg", `AUTHORITY=${authority}`, "tools/server"])),
        docker(["build", "-q", "-t", "broken-site", "-"], { input: "FROM portfolio-site\nENTRYPOINT [\"false\"]\n" }),
        ...["database", "umami", "proxy"].flatMap((service) => ["trial", "broken"].map((name) => docker(["tag", `portfolio-${service}`, `${name}-${service}`]))),
      ]);
      await docker(["tag", "trial-backup", "broken-backup"]);
      await publish(BROKEN, "broken");
      await publish(SECOND, "trial");
    })(),
  ]);
  // Sans clé, la préparation fermerait la porte à Harold : elle s'arrête avant.
  const prepare = (options) => compose(["exec", "-T", "--user", "ubuntu", "server", "sudo", `IMAGES=${REGISTRY}`, "bash", "/prepare"], options);
  assert.match(await prepare({ refused: true }), /ajoutez d'abord votre clé/);
  await server("for home in /root /home/ubuntu; do install -d -m 700 $home/.ssh; done; tee /root/.ssh/authorized_keys > /home/ubuntu/.ssh/authorized_keys; chown -R ubuntu:ubuntu /home/ubuntu/.ssh", { input: maintenance });
  await prepare();
  assert.match(await portfolio(["update"], { refused: true }), /il manque les réglages/);
  await portfolio(["settings"], { input: "portfolio.test\nsite\n" });
  // Le nom « portfolio.test » n'existe pas : Caddy se fait ses propres certificats.
  await server("echo 'CERTIFICATES=\"local_certs\"' >> /srv/portfolio/settings");
  await portfolio(["key", "mail"], { input: `${MAIL_KEY}\n` });
  await portfolio(["update", FIRST]);
});
after(clean);

test("SEC-20 : le serveur ne s'ouvre qu'avec la clé, jamais avec un mot de passe ni avec le compte principal", async () => {
  // Avant la préparation, un mot de passe suffisait.
  assert.match(offered, /password/);
  assert.equal(await shell("visitor", `${SSH} ubuntu@portfolio.test sudo id -un`), "root\n");
  const password = await shell("visitor", `${SSH} -o PubkeyAuthentication=no ubuntu@portfolio.test true 2>&1 < /dev/null`, { refused: true });
  assert.match(password, /Permission denied \(publickey\)/);
  assert.match(await shell("visitor", `${SSH} root@portfolio.test true 2>&1`, { refused: true }), /Permission denied \(publickey\)/);
});

test("SEC-21 : les corrections du système et de Docker s'installent la nuit, avec un redémarrage à 4 h 30 s'il le faut", async () => {
  const [settings, origins, zone] = await Promise.all([
    server("apt-config dump | grep -E 'Unattended-Upgrade|Periodic'"),
    server("unattended-upgrade --dry-run --debug 2>&1 | grep -i 'allowed origins are'"),
    server("cat /etc/timezone 2> /dev/null; readlink /etc/localtime; systemctl is-enabled apt-daily-upgrade.timer unattended-upgrades"),
  ]);
  for (const line of [/Update-Package-Lists "1"/, /Periodic::Unattended-Upgrade "1"/, /Automatic-Reboot "true"/, /Automatic-Reboot-Time "04:30"/]) assert.match(settings, line);
  assert.match(origins, /-security/);
  assert.match(origins, /origin=Docker/);
  assert.match(zone, /Europe\/Paris/);
  assert.equal(zone.match(/enabled/g).length, 2);
});

test("SEC-18 : HTTP mène à HTTPS, www mène au site, et l'adresse en chiffres ne répond pas", async () => {
  const goes = async (from, to) => assert.equal((await visit(from)).status, `301 ${to}`, from);
  await Promise.all([
    goes("http://portfolio.test/fr/contact", "https://portfolio.test/fr/contact"),
    goes("http://www.portfolio.test/en", "https://portfolio.test/en"),
    goes("https://www.portfolio.test/en?a=1", "https://portfolio.test/en?a=1"),
    goes("http://admin.portfolio.test/", "https://admin.portfolio.test/"),
    goes("http://mesures.portfolio.test/", "https://mesures.portfolio.test/"),
  ]);
  const [number] = await addresses("server");
  for (const scheme of ["http", "https"]) await shell("visitor", `curl -sk -m 5 ${scheme}://${number}/`, { refused: true });
});

test("Avant l'ouverture, seules les connexions choisies voient le site, en IPv4 et en IPv6", async () => {
  const seen = async (from) => Promise.all([4, 6].flatMap((ip) => HOSTS.filter((host) => !host.startsWith("www")).map((host) => visit(`https://${host}/`, { from, ip, more: "-H 'Accept-Language: fr'" }))));
  for (const { status, text } of await seen("visitor")) {
    assert.equal(status, "503");
    assert.match(text, /Je reviens vite/);
  }
  assert.match(await portfolio(["only", "tout le monde"], { refused: true }), /n'est pas une adresse/);
  await portfolio(["only", ...(await addresses("visitor"))]);
  const [mine, others] = await Promise.all([seen("visitor"), seen("other-visitor")]);
  // L'administration mène à sa connexion. Sans elle, les mesures n'existent pas (SEC-19).
  assert.deepEqual(mine.map(({ status }) => status.slice(0, 3)), ["200", "302", "404", "200", "302", "404"]);
  assert.ok(others.every(({ status }) => status === "503"));
  const { status, text } = await visit("https://portfolio.test/fr", { more: "-D -" });
  assert.equal(status, "200");
  assert.match(text, /strict-transport-security: max-age=31536000/);
  // La page des composants est un outil de développement.
  assert.equal((await visit("https://portfolio.test/fr/composants")).status, "404");
});

test("SEC-17 : un programme posé dans le dossier des fichiers ne démarre pas", async () => {
  const program = "/files/programme";
  await inside("site", `cp /bin/busybox ${program} && chmod 755 ${program}`);
  assert.match(await inside("site", `${program} true`, { refused: true }), /Permission denied/);
  assert.match(await server("/srv/portfolio/files/programme true", { refused: true }), /Permission denied/);
  await inside("site", `rm ${program}`);
});

test("SEC-22, SEC-28 : chaque service ne lit que ses clés, et chaque compte des bases a son mot de passe", async () => {
  const expected = {
    site: "spring.datasource.password spring.mail.password visits.database-password",
    database: "backup site",
    "visits-database": "backup site visits",
    umami: "visits",
    backup: "database.backup heartbeat outside visits-database.backup",
    proxy: "",
  };
  await Promise.all(Object.entries(expected).map(async ([service, keys]) => {
    assert.equal((await inside(service, "ls /run/secrets 2> /dev/null | xargs echo")).trim(), keys, service);
    if (keys) assert.match(await inside(service, `echo x > /run/secrets/${keys.split(" ")[0]}`, { refused: true }), /Read-only file system|Permission denied/, service);
  }));
  // Un autre compte du serveur ne lit aucune clé.
  assert.match(await compose(["exec", "-T", "--user", "ubuntu", "server", "ls", "/srv/portfolio/secrets"], { refused: true }), /Permission denied/);
  for (const [account, base] of [["site", "database:5432/portfolio"], ["backup", "database:5432/portfolio"], ["visits", "visits-database:5432/umami"], ["site", "visits-database:5432/umami"]]) {
    assert.match(await inside("backup", `PGPASSFILE=/tmp/rien psql -w -d postgresql://${account}@${base} -c 'select 1'`, { refused: true }), /no password supplied/, account);
  }
  // La clé des sauvegardes n'écrit pas dans la base, et celle de la base du site n'ouvre pas celle des visites.
  assert.match(await inside("backup", ". open-databases; psql -d \"$SITE_DATABASE\" -c 'delete from message'", { refused: true }), /permission denied for table/);
  assert.match(await inside("backup", "PGPASSWORD=\"$(cat /run/secrets/database.backup)\" psql -d \"$VISITS_DATABASE\" -c 'select 1'", { refused: true }), /password authentication failed/);
  // SEC-19 : les bases n'ont aucun chemin vers Internet.
  const [outside] = await addresses("internet");
  await inside("site", `nc -z -w 3 ${outside} 443`);
  for (const service of ["database", "visits-database", "umami"]) await inside(service, `nc -z -w 3 ${outside} 443`, { refused: true });
  // Aucune clé dans les réglages visibles des conteneurs, ni dans leurs journaux.
  const known = (await server("cat /srv/portfolio/secrets/*database.*")).match(/[0-9a-f]{64}/g);
  assert.equal(new Set(known).size, 5);
  const shown = await server("docker inspect $(docker ps -q); for name in $(docker ps -q); do docker logs $name 2>&1; done");
  for (const secret of [...known, MAIL_KEY]) assert.ok(!shown.includes(secret));
});

const waiting = (more = "") => sql(`select count(*) from outgoing_email ${more}`);

test("SEC-24 : un faux serveur de messagerie ne reçoit rien, car son certificat est contrôlé", async () => {
  await sql("insert into outgoing_email (recipient, subject, paragraphs, created_at, next_attempt_at) values ('essai@example.com', 'E-mail d’essai', '{\"Bonjour.\"}', now(), now())");
  await until("le refus", async () => (await waiting("where attempts > 0")) === "1", 90);
  assert.match(await server("docker logs portfolio-site-1 2>&1"), /unable to find valid certification path/);
});

test("SEC-28 : une nouvelle version s'essaie d'abord à côté, avec une copie des contenus, sans être vue ni rien envoyer", async () => {
  await sql("insert into site_setting values ('FULL_NAME', 'Nom Inventé') on conflict (name) do update set value = excluded.value");
  await server("echo contenu > /srv/portfolio/files/essai.txt && chown 1000:1000 /srv/portfolio/files/essai.txt");
  assert.match(await portfolio(["try"]), /La version 2222222 tourne à côté du site/);
  // SEC-19 : Nmap essaie les 65 535 portes, en IPv4 et en IPv6, pendant que le site et l'essai tournent.
  const scan = (option) => shell("other-visitor", `nmap ${option} -Pn -p- -T4 --min-rate 4000 -oG - portfolio.test | grep Ports:`);
  const [tunnelled, status, ...scans] = await Promise.all([
    shell("visitor", `${SSH} -f -N -L 8088:127.0.0.1:8088 ubuntu@portfolio.test && curl -s -o /dev/null -w '%{http_code} ' http://localhost:8088/fr && curl -s -o /dev/null -w '%{http_code} %{redirect_url}' http://admin.localhost:8088/`),
    portfolio(["status"]),
    scan(""),
    scan("-6"),
  ]);
  assert.equal(tunnelled, "200 302 http://admin.localhost:8088/connexion");
  assert.match(status, /Version {4}: 1111111, et un essai de 2222222/);
  for (const found of scans) {
    assert.deepEqual(found.match(/\d+\/open\/tcp/g), ["22/open/tcp", "80/open/tcp", "443/open/tcp"]);
    assert.match(found, /filtered \(65532\)/);
  }
  const trial = (service, command) => server(`docker exec portfolio-try-${service}-1 ${command}`);
  assert.equal((await trial("database", "psql -At -U portfolio -d portfolio -c \"select value from site_setting where name = 'FULL_NAME'\"")).trim(), "Nom Inventé");
  assert.equal((await trial("database", "psql -At -U portfolio -d portfolio -c 'select count(*) from outgoing_email'")).trim(), "0");
  assert.equal((await trial("site", "cat /files/essai.txt")).trim(), "contenu");
  // La mémoire des deux ensemble, sur un serveur de 4 Go.
  const used = (await server("docker stats --no-stream --format '{{.MemUsage}}'")).trim().split("\n").reduce((sum, line) => sum + parseFloat(line) * (line.includes("GiB /") ? 1024 : 1), 0);
  assert.ok(used < 2500, `${used} Mo`);
  assert.match(await portfolio(["try", "stop"]), /effacée/);
  assert.equal((await server("docker ps -aq --filter name=portfolio-try; docker volume ls -q | grep portfolio-try; true")).trim(), "");
  // Celui du vrai site attend toujours.
  assert.equal(await waiting(), "1");
});

test("SEC-28 : une mise à jour garde les contenus, puis les e-mails partent avec la clé et en connexion chiffrée", async () => {
  // Une version qui ne démarre pas se voit dès l'essai. Il est oublié ici sans être arrêté : la mise à jour s'en charge.
  assert.match(await portfolio(["try", BROKEN], { refused: true }), /Cette version ne démarre pas avec vos contenus\. Le site n'a pas changé/);
  assert.match(await portfolio(["update"]), /Le site a maintenant la version 2222222/);
  assert.equal((await server("docker ps -aq --filter name=portfolio-try")).trim(), "");
  await sql("update outgoing_email set next_attempt_at = now()");
  await until("l'e-mail", async () => (await waiting()) === "0", 90);
  const { messages } = JSON.parse(await shell("mail", "wget -q -O - http://localhost:8025/api/v1/messages"));
  assert.deepEqual(messages.map(({ Subject, From, To }) => [Subject, From.Address, To[0].Address]), [["E-mail d’essai", "contact@portfolio.test", "essai@example.com"]]);
  assert.equal(await sql("select value from site_setting where name = 'FULL_NAME'"), "Nom Inventé");
});

/** Fait comme Harold : lit la clé à l'écran, la range, puis la recolle. */
function createKey() {
  return new Promise((done, failed) => {
    const command = spawn("docker", ["compose", "-f", "tools/server/compose.yaml", "exec", "-T", "--user", "ubuntu", "server", "portfolio", "create-key"], { cwd: root, env });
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

test("SEC-23, SEC-31 : la copie part chiffrée à l'extérieur, et le signal attendu chaque jour part avec elle", async () => {
  assert.match(await portfolio(["key", "outside"], { input: "compte\n", refused: true }), /32 signes/);
  await portfolio(["key", "outside"], { input: [ACCOUNT, ...ACCESS, ""].join("\n") });
  await portfolio(["key", "heartbeat"], { input: `https://incidents.betterstack.com${SIGNAL}\n` });
  key = await createKey();

  await sql(`\\set width 800\n\\set height 600\n${readFileSync(resolve(root, "tools/backup/invented.sql"), "utf8")}`);
  for (const name of [`${"a".repeat(32)}-800.webp`, `${"b".repeat(32)}.pdf`]) await inside("site", `cat > /files/${name}`, { input: "inventé" });
  copy = /site-\S+\.age/.exec(await portfolio(["make-copy"]))[0];
  assert.equal(await shell("storage", `head -c 21 /outside/site/${copy}`), "age-encryption.org/v1");
  assert.match(await compose(["logs", "internet"]), new RegExp(SIGNAL));
  assert.match(await portfolio(["status"]), new RegExp(copy));
});

test("SEC-28 : une version qui ne démarre pas est retirée seule, et le site continue", async () => {
  const refusal = await portfolio(["update", BROKEN], { refused: true });
  assert.match(refusal, /L'ancienne revient[^]*Le site a gardé sa version : 2222222/);
  assert.equal((await visit("https://portfolio.test/fr")).status, "200");
  assert.match(await portfolio(["status"]), /Version {4}: 2222222/);
  assert.match(await portfolio(["update", "4".repeat(40)], { refused: true }), /n'est pas dans le registre/);
  // Revenir à la version d'avant, puis à celle-ci.
  assert.match(await portfolio(["back"]), /version 1111111/);
  assert.match(await portfolio(["back"]), /version 2222222/);
});

test("SEC-11 : deux connexions ont chacune leurs cinq messages par heure, en IPv4 et en IPv6", async () => {
  await portfolio(["open"]);
  const send = (from, ip) => shell(from, `cd /tmp; for time in 1 2 3 4 5 6; do curl -sk -${ip} https://portfolio.test/fr/contact > form-${ip}; sleep 4
    curl -sk -${ip} -o answer-${ip} -w '%{http_code} ' -H 'Origin: https://portfolio.test' --data-urlencode "mark=$(sed -n 's/.*name="mark" value="\\([^"]*\\)".*/\\1/p' form-${ip})" \
      -d "subject=$(sed -n 's/.*name="subject" required value="\\([^"]*\\)".*/\\1/p' form-${ip} | head -1)" -d name=Essai -d email=essai-$time@example.com -d message=Bonjour -d site= -d company= -d other= https://portfolio.test/fr/contact; done`);
  const answers = await Promise.all([["visitor", 4], ["visitor", 6], ["other-visitor", 4], ["other-visitor", 6]].map(([from, ip]) => send(from, ip)));
  for (const answer of answers) {
    const codes = answer.trim().split(" ");
    assert.equal(new Set(codes.slice(0, 5)).size, 1, answer);
    assert.notEqual(codes[5], codes[4], answer);
  }
  assert.equal(await sql("select count(*) from message where name = 'Essai'"), "20");
});

test("Les messages et les visites des essais s'effacent avant l'ouverture, jamais après", async () => {
  assert.match(await portfolio(["forget-trials"], { input: "effacer\n", refused: true }), /le site est ouvert/);
  await portfolio(["only", ...(await addresses("visitor"))]);
  await visit("https://portfolio.test/visits", { more: "-H 'Origin: https://portfolio.test' -H 'User-Agent: Mozilla/5.0 Firefox/140.0' -d page=/fr" });
  await until("la visite", async () => Number(await visits("select count(*) from website_event")) > 0);
  assert.match(await portfolio(["forget-trials"], { input: "oui\n", refused: true }), /pas confirmé/);
  await portfolio(["forget-trials"], { input: "effacer\n" });
  assert.equal(await sql("select (select count(*) from message) + (select count(*) from contact_sending)"), "0");
  assert.equal(await visits("select (select count(*) from website_event) + (select count(*) from session)"), "0");
  assert.equal(await visits("select count(*) from website"), "1");
  assert.equal(await sql("select count(*) from project"), "1");
});

test("SEC-21 : après un redémarrage du serveur, tout le site revient seul", async () => {
  await compose(["restart", "server"]);
  await compose(["restart", "registry-out"]);
  await until("le site", async () => (await visit("https://portfolio.test/fr").catch(() => ({}))).status === "200", 150);
  await until("tous les services", async () => !/starting|unhealthy|Exited/.test(await portfolio(["status"])), 90);
  assert.match(await server("mount | grep /srv/portfolio/files"), /noexec/);
  assert.match(await server("ufw status"), /Status: active/);
});

test("S-02 : une copie se remet en entier sur un serveur vide, depuis l'extérieur ou depuis un fichier", async () => {
  await server(`docker exec portfolio-backup-1 cat /backups/${copy} > /home/ubuntu/${copy}`);
  assert.match(await portfolio(["restore", copy], { input: `${key}\n`, refused: true }), /ce site a déjà un contenu/);
  assert.match(await portfolio(["empty"], { input: "oui\n", refused: true }), /pas confirmé/);
  assert.match(await portfolio(["empty"], { input: "vider\n" }), /Copie réussie[^]*Le site est vide/);
  assert.equal(await server("find /srv/portfolio/files -mindepth 1"), "");
  assert.equal(await sql("select count(*) from project"), "0");
  assert.match(await portfolio(["restore"]), new RegExp(`${copy}[^]*portfolio restore <copie>`));
  assert.match(await portfolio(["restore", copy], { input: "AGE-SECRET-KEY-FAUSSE\n", refused: true }), /cette clé n'ouvre pas cette copie/);
  // Un refus laisse le site en marche.
  assert.equal((await visit("https://portfolio.test/fr")).status, "200");
  assert.match(await portfolio(["restore", `/home/ubuntu/${copy}`], { input: `${key}\n` }), /Le site est restauré[^]*portfolio access-link/);
  assert.match((await visit("https://portfolio.test/fr")).text, /Projet inventé/);
  assert.match((await visit("https://portfolio.test/fr")).text, /Nom Inventé/);
  assert.equal(await sql("select closed_at is not null from administrator"), "t");
  assert.match(await portfolio(["access-link"]), /https:\/\/admin\.portfolio\.test/);
  assert.match(await portfolio(["close-administration"]), /L'administration est fermée/);
  assert.match(await portfolio(["make-copy"]), /Copie réussie/);
});

test("SEC-32 : chaque clé du serveur se change en une commande, et le site continue", async () => {
  const siteKey = () => inside("site", "sha256sum < /keys/access.key");
  const oldKey = await siteKey();
  await portfolio(["key", "site"]);
  assert.notEqual(await siteKey(), oldKey);
  assert.match(await portfolio(["journal"]), /happened_at/);
  const passwords = () => server("cat /srv/portfolio/secrets/*database.* | sha256sum");
  const old = await passwords();
  await portfolio(["key", "databases"]);
  assert.notEqual(await passwords(), old);
  assert.equal((await visit("https://portfolio.test/fr")).status, "200");
  assert.match(await portfolio(["make-copy"]), /Copie réussie/);
});

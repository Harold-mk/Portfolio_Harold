// Compare les outils du projet à la liste publique des failles connues (SEC-25).
//   node tools/vulnerabilities/scan.mjs                    outils Java, de l'administration et des tests
//   node tools/vulnerabilities/scan.mjs image:latest ...   composants d'une image Docker
// Une faille notée 7 sur 10 ou plus est un échec. Une faille sans note aussi : c'est le cas des outils piégés.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SEVERE = 7;
const root = resolve(import.meta.dirname, "../..");

export function severeFlaws(report) {
  const flaws = new Map();
  for (const { packages } of report.results ?? []) {
    for (const { package: tool, groups } of packages) {
      for (const { ids, max_severity: severity } of groups ?? []) {
        if (severity && Number(severity) < SEVERE) continue;
        const flaw = { tool: tool.name, version: tool.version, id: ids[0], severity: severity || "sans note" };
        flaws.set(Object.values(flaw).join(" "), flaw);
      }
    }
  }
  return [...flaws.values()];
}

// Une ligne de Maven : groupe:nom:type[:variante]:version:usage
export function readMavenList(text) {
  const tools = [];
  for (const line of text.replace(/\u001b\[[0-9;]*m/g, "").split(/\r?\n/)) {
    const parts = line.trim().split(" ")[0].split(":");
    if (parts.length >= 5) tools.push({ name: `${parts[0]}:${parts[1]}`, version: parts.at(-2) });
  }
  if (tools.length === 0) throw new Error("Aucun outil trouvé dans la liste de Maven.");
  return tools;
}

function runScanner(...args) {
  const run = spawnSync("osv-scanner", ["scan", ...args, "--format", "json"], { encoding: "utf8", maxBuffer: 2 ** 28 });
  // 0 : aucune faille. 1 : des failles, à trier par note. Tout le reste : le contrôle n'a pas eu lieu.
  if (run.error || run.status > 1) throw new Error(`OSV-Scanner n'a pas pu travailler : ${run.error ?? run.stderr}`);
  // Un outil sans version est écarté sans bruit : le contrôle réussirait sans l'avoir regardé.
  if (args[0] === "source" && /unscannable/.test(run.stderr)) throw new Error(`Des outils n'ont pas été contrôlés : ${run.stderr}`);
  return severeFlaws(JSON.parse(run.stdout));
}

function inTemporaryFolder(work) {
  const folder = mkdtempSync(join(tmpdir(), "vulnerabilities-"));
  try {
    return work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// OSV-Scanner ne trouve pas dans pom.xml les versions fixées par Spring Boot. Maven les connaît toutes.
function listJavaTools() {
  return inTemporaryFolder((folder) => {
    const file = join(folder, "tools.txt");
    const maven = process.platform === "win32" ? ".\\mvnw.cmd" : "./mvnw";
    const run = spawnSync(`${maven} -q -B dependency:list "-DoutputFile=${file}"`, { cwd: root, shell: true, encoding: "utf8" });
    if (run.status !== 0) throw new Error(`Maven n'a pas donné sa liste : ${run.stdout}${run.stderr}`);
    return readMavenList(readFileSync(file, "utf8"));
  });
}

export function scanJavaTools(tools) {
  return inTemporaryFolder((folder) => {
    const file = join(folder, "osv-scanner.json");
    const packages = tools.map((tool) => ({ package: { ...tool, ecosystem: "Maven" } }));
    writeFileSync(file, JSON.stringify({ results: [{ packages }] }));
    return runScanner("source", "--lockfile", `osv-scanner:${file}`);
  });
}

// libvips est fabriqué dans l'image du site : aucun registre ne le connaît. Il est contrôlé par la version exacte de son code.
export function readLibvips(dockerfile) {
  const read = (name) => new RegExp(`^ARG LIBVIPS_${name}=(\\S+)$`, "m").exec(dockerfile)?.[1];
  const libvips = { version: read("VERSION"), commit: read("COMMIT") };
  if (!/^\d+\.\d+\.\d+$/.test(libvips.version) || !/^[0-9a-f]{40}$/.test(libvips.commit)) throw new Error("La version de libvips est illisible.");
  return libvips;
}

export function scanLibvips({ commit }) {
  return inTemporaryFolder((folder) => {
    const file = join(folder, "osv-scanner.json");
    writeFileSync(file, JSON.stringify({ results: [{ packages: [{ package: { name: "libvips", commit } }] }] }));
    return runScanner("source", "--lockfile", `osv-scanner:${file}`);
  });
}

// Un numéro de code changé par erreur donnerait un contrôle réussi, mais vide.
export function checkLibvipsCommit({ version, commit }) {
  const run = spawnSync("git", ["ls-remote", "https://github.com/libvips/libvips", `refs/tags/v${version}`, `refs/tags/v${version}^{}`], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`Le dépôt de libvips ne répond pas : ${run.error ?? run.stderr}`);
  if (!run.stdout.split("\n").some((line) => line.startsWith(commit))) throw new Error(`Le Dockerfile ne donne pas le code de libvips ${version}.`);
}

function main(images) {
  const checks = images.map((image) => [`Image ${image}`, () => runScanner("image", image)]);
  if (checks.length === 0) {
    const javaTools = listJavaTools();
    checks.push([`${javaTools.length} outils Java`, () => scanJavaTools(javaTools)]);
    const libvips = readLibvips(readFileSync(join(root, "Dockerfile"), "utf8"));
    checkLibvipsCommit(libvips);
    checks.push([`libvips ${libvips.version}`, () => scanLibvips(libvips)]);
    checks.push(["Outils de l'administration", () => runScanner("source", "--lockfile", join(root, "admin-ui/package-lock.json"))]);
    checks.push(["Bibliothèques de Caddy", () => runScanner("source", "--lockfile", join(root, "proxy/go.mod"))]);
    checks.push(["Outils de la sauvegarde", () => runScanner("source", "--lockfile", join(root, "backup/go.mod"))]);
    checks.push(["Outils des tests du navigateur", () => runScanner("source", "--lockfile", join(root, "browser-tests/package-lock.json"))]);
  }
  for (const [name, check] of checks) {
    const flaws = check();
    console.log(`${name} : ${flaws.length === 0 ? "aucune faille grave connue" : `${flaws.length} faille(s) grave(s)`}`);
    for (const { tool, version, id, severity } of flaws) console.log(`  ${tool} ${version} · ${id} · ${severity}`);
    if (flaws.length > 0) process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));

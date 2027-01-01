// Vérifie le contrôle des failles connues (SEC-25) et le réglage des mises à jour (SEC-26).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkLibvipsCommit, readLibvips, readMavenList, scanJavaTools, scanLibvips, severeFlaws } from "./scan.mjs";

const root = resolve(import.meta.dirname, "../..");
const report = (id, severity) => ({
  results: [
    {
      source: { path: "exemple" },
      packages: [{ package: { name: "outil", version: "1.0" }, groups: [{ ids: [id], max_severity: severity }] }],
    },
  ],
});

test("SEC-25 : un outil volontairement ancien est refusé", () => {
  const flaws = scanJavaTools([{ name: "org.apache.logging.log4j:log4j-core", version: "2.14.1" }]);
  assert.ok(flaws.some((flaw) => flaw.tool === "org.apache.logging.log4j:log4j-core" && flaw.severity === "10.0"), JSON.stringify(flaws));
});

test("SEC-25 : une faille bloque à partir de 7 sur 10", () => {
  assert.equal(severeFlaws(report("GHSA-exemple", "6.9")).length, 0);
  assert.equal(severeFlaws(report("GHSA-exemple", "7.0")).length, 1);
  assert.equal(severeFlaws(report("GHSA-exemple", "10.0")).length, 1);
});

test("SEC-25 : une faille sans note bloque aussi, comme un outil piégé", () => {
  assert.equal(severeFlaws(report("MAL-2026-1", "")).length, 1);
  assert.equal(severeFlaws(report("GO-2026-1", undefined)).length, 1);
});

test("SEC-25 : la liste de Maven garde chaque outil avec sa version", () => {
  const list = [
    "",
    "The following files have been resolved:",
    "   org.postgresql:postgresql:jar:42.7.13:runtime -- module org.postgresql.jdbc",
    "   io.netty:netty-transport-native-epoll:jar:linux-x86_64:4.2.1:compile",
    "   org.junit.jupiter:junit-jupiter:jar:6.1.3:test\u001b[36m -- module org.junit.jupiter\u001b[0;1m [auto]\u001b[m",
  ].join("\n");
  assert.deepEqual(readMavenList(list), [
    { name: "org.postgresql:postgresql", version: "42.7.13" },
    { name: "io.netty:netty-transport-native-epoll", version: "4.2.1" },
    { name: "org.junit.jupiter:junit-jupiter", version: "6.1.3" },
  ]);
});

test("SEC-25 : une liste vide est une erreur, pas un succès", () => {
  assert.throws(() => readMavenList("The following files have been resolved:\n   none\n"), /Aucun outil/);
});

test("SEC-25 : un libvips ancien est refusé, et celui du site est bien reconnu", () => {
  const old = { version: "8.15.0", commit: "64ee84f842dceb77cfa862d57271672d85ebe3a7" };
  assert.ok(scanLibvips(old).some((flaw) => flaw.id === "CVE-2025-29769"));
  const current = readLibvips(readFileSync(join(root, "Dockerfile"), "utf8"));
  assert.doesNotThrow(() => checkLibvipsCommit(current));
  assert.throws(() => checkLibvipsCommit({ ...current, commit: old.commit }), /Dockerfile/);
  assert.throws(() => readLibvips("ARG LIBVIPS_VERSION=8.19.0"), /illisible/);
});

test("SEC-25 : chaque image fabriquée ici est contrôlée, à chaque envoi et chaque nuit", () => {
  const built = [...readFileSync(join(root, "compose.yaml"), "utf8").matchAll(/^  ([\w-]+):\n(?:    .*\n)*?    build:/gm)].map((match) => `portfolio-${match[1]}:latest`);
  assert.ok(built.length >= 6, built.join(", "));
  for (const workflow of ["checks", "nightly"]) {
    const text = readFileSync(join(root, `.github/workflows/${workflow}.yml`), "utf8");
    for (const image of built) assert.ok(text.includes(image), `${workflow} : ${image}`);
  }
});

test("SEC-26 : chaque famille d'outils est suivie chaque mois, avec 7 jours d'attente", () => {
  const settings = readFileSync(join(root, ".github/dependabot.yml"), "utf8");
  const updates = settings.slice(settings.indexOf("\nupdates:")).split(/\n  - package-ecosystem: /).slice(1);
  assert.deepEqual(updates.map((update) => update.split("\n")[0]).sort(), ["docker", "docker-compose", "docker-compose", "github-actions", "gomod", "maven", "npm", "npm"]);
  // Chaque dossier qui fabrique une image ou qui a ses bibliothèques est suivi, seul sur sa ligne ou avec d'autres.
  const followed = {
    npm: ["/browser-tests", "/admin-ui"],
    "docker-compose": ["/", "/tools/attack", "/tools/server"],
    docker: ["/", "/database", "/mail", "/proxy", "/umami", "/backup", "/tools/server"],
    gomod: ["/proxy", "/backup"],
  };
  for (const [family, folders] of Object.entries(followed)) {
    const found = updates.filter((update) => update.startsWith(`${family}\n`)).flatMap((update) => /\n    director(?:y|ies): (.*)/.exec(update)[1].replace(/[[\]" ]/g, "").split(","));
    assert.deepEqual(found.sort(), folders.sort(), family);
  }
  for (const update of updates) assert.match(update, /cooldown:\n      default-days: 7(\n|$)/);
  // Une même bibliothèque peut être découpée en plusieurs : ses corrections de sécurité arrivent ensemble.
  const libraries = updates.find((update) => update.startsWith("gomod\n"));
  assert.match(libraries, /\n    groups:\n      security:\n        applies-to: security-updates\n        patterns: \["\*"\](\n|$)/);
  const intervals = [...settings.matchAll(/interval: (\w+)/g)].map((match) => match[1]);
  assert.ok(intervals.length > 0 && intervals.every((interval) => interval === "monthly"), intervals.join(", "));
});

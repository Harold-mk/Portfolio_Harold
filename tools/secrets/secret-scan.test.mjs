// Vérifie que le contrôle lancé avant chaque commit refuse une clé, et laisse passer un fichier normal.
// Chaque essai se fait dans un dépôt temporaire, pour ne jamais toucher au vrai.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

function tryCommit(fileName, content, installedVersion) {
  const repository = mkdtempSync(join(tmpdir(), "secret-scan-"));
  const env = { ...process.env };
  const git = (...args) => spawnSync("git", args, { cwd: repository, encoding: "utf8", env });
  try {
    git("init", "-q");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    git("config", "core.hooksPath", ".githooks");
    cpSync(join(root, ".githooks"), join(repository, ".githooks"), { recursive: true });
    cpSync(join(root, ".betterleaks.toml"), join(repository, ".betterleaks.toml"));
    if (installedVersion) {
      // Un faux programme, placé devant le vrai, annonce la version à essayer.
      const programs = join(repository, ".git", "programs");
      mkdirSync(programs);
      writeFileSync(join(programs, "betterleaks"), `#!/bin/sh\necho ${installedVersion}\n`);
      chmodSync(join(programs, "betterleaks"), 0o755);
      const path = Object.keys(env).find((name) => name.toUpperCase() === "PATH");
      env[path] = programs + delimiter + env[path];
    }
    writeFileSync(join(repository, fileName), content);
    git("add", fileName);
    const commit = git("commit", "-m", "essai");
    return { accepted: commit.status === 0, output: commit.stdout + commit.stderr };
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
}

// Les fausses valeurs sont fabriquées pendant le test : écrites ici, elles bloqueraient ce fichier.
const letters = (length) =>
  Array.from(randomBytes(length), (byte) => "ABCDEFGHJKLMNPQRSTUVWXYZ234567"[byte % 30]).join("");

// Betterleaks laisse passer environ une clé d'accès sur neuf quand elle est tirée au hasard. Celle-ci ne change pas.
test("Secrets : une fausse clé d'accès est refusée", () => {
  const result = tryCommit("config.properties", `storage.key=${"AK" + "IA"}${"Q3ZB7XK5TM2WHV6R"}\n`);
  assert.equal(result.accepted, false, result.output);
});

test("Secrets : une clé privée est refusée", () => {
  const dashes = "-".repeat(5);
  const body = randomBytes(300).toString("base64");
  const result = tryCommit("cle.txt", `${dashes}BEGIN PRIVATE KEY${dashes}\n${body}\n${dashes}END PRIVATE KEY${dashes}\n`);
  assert.equal(result.accepted, false, result.output);
});

test("Secrets : un mot de passe de base de données est refusé", () => {
  const result = tryCommit("application.yaml", `spring:\n  datasource:\n    password: ${letters(20)}\n`);
  assert.equal(result.accepted, false, result.output);
});

test("Secrets : une adresse e-mail personnelle est refusée", () => {
  const result = tryCommit("contact.html", `<a href="mailto:quelqu.un@${"gm" + "ail"}.com">E-mail</a>\n`);
  assert.equal(result.accepted, false, result.output);
});

test("Secrets : un fichier normal est accepté", () => {
  const result = tryCommit("page.html", "<h1>Bonjour</h1>\n<a href=\"mailto:contact@example.com\">E-mail</a>\n");
  assert.equal(result.accepted, true, result.output);
});

test("Secrets : une autre version majeure de Betterleaks est refusée", () => {
  const result = tryCommit("page.html", "<h1>Bonjour</h1>\n", "2.0.3");
  assert.equal(result.accepted, false, result.output);
  assert.match(result.output, /1\.10\.1/);
});

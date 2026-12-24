// Vérifie que le contrôle lancé avant chaque commit refuse une clé, et laisse passer un fichier normal.
// Chaque essai se fait dans un dépôt temporaire, pour ne jamais toucher au vrai.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

function tryCommit(fileName, content) {
  const repository = mkdtempSync(join(tmpdir(), "secret-scan-"));
  const git = (...args) => spawnSync("git", args, { cwd: repository, encoding: "utf8" });
  try {
    git("init", "-q");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    git("config", "core.hooksPath", ".githooks");
    cpSync(join(root, ".githooks"), join(repository, ".githooks"), { recursive: true });
    cpSync(join(root, ".gitleaks.toml"), join(repository, ".gitleaks.toml"));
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

test("Secrets : une fausse clé d'accès est refusée", () => {
  const result = tryCommit("config.properties", `storage.key=${"AK" + "IA"}${letters(16)}\n`);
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

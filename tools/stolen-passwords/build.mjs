// Fabrique la liste des mots de passe volés (SEC-01) : node tools/stolen-passwords/build.mjs
// Source : SecLists, licence MIT. Seuls les mots de passe de 15 caractères ou plus servent, les autres sont déjà refusés.
// Le dépôt est public : la liste n'y entre pas en clair. Chaque mot de passe est réduit aux 8 premiers octets
// de son empreinte SHA-256, sans tenir compte des majuscules. Les empreintes sont triées, pour une recherche rapide.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const COMMIT = "c205c36a445bff37f8e58a9ec829105cd4975c58";
const SOURCE = `https://raw.githubusercontent.com/danielmiessler/SecLists/${COMMIT}`;
const MINIMUM = 15;
const folder = resolve(import.meta.dirname, "../../src/main/resources/stolen-passwords");

async function download(path) {
  const response = await fetch(`${SOURCE}/${path}`);
  if (!response.ok) throw new Error(`${path} : réponse ${response.status}`);
  return response.text();
}

const [list, license] = await Promise.all([
  download("Passwords/Common-Credentials/xato-net-10-million-passwords.txt"),
  download("LICENSE"),
]);

const digests = new Set();
for (const line of list.split(/\r?\n/)) {
  const password = line.normalize("NFKC").toLowerCase();
  if ([...password].length >= MINIMUM) digests.add(createHash("sha256").update(password).digest("hex").slice(0, 16));
}

mkdirSync(folder, { recursive: true });
writeFileSync(resolve(folder, "digests.bin"), Buffer.from([...digests].sort().join(""), "hex"));
writeFileSync(resolve(folder, "LICENSE-seclists.txt"), license);
console.log(`${digests.size} mots de passe volés de ${MINIMUM} caractères ou plus`);

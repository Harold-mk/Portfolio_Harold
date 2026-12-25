import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { type Page, expect } from "@playwright/test";

export const admin = process.env.ADMIN_URL ?? "http://admin.localhost:8080";

// ---------- Le vrai serveur ----------

const exchange = "/access-links";

/** Avant tous les tests : efface ce qu'un lancement interrompu a pu laisser. */
export default function cleanExchange(): void {
  for (const file of ["lock", "ask", "answer"]) {
    rmSync(`${exchange}/${file}`, { recursive: true, force: true });
  }
}

/** Il n'y a qu'un compte : les tests qui s'y connectent passent l'un après l'autre. */
export async function withAccount(work: () => Promise<void>): Promise<void> {
  for (;;) {
    try {
      mkdirSync(`${exchange}/lock`);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      await wait(200);
    }
  }
  try {
    await work();
  } finally {
    rmSync(`${exchange}/lock`, { recursive: true, force: true });
  }
}

/** SEC-06 : lance la vraie commande dans le conteneur du site, et lit le lien qu'elle affiche. */
export async function askForLink(): Promise<string> {
  rmSync(`${exchange}/answer`, { force: true });
  writeFileSync(`${exchange}/ask`, "");
  await expect.poll(() => existsSync(`${exchange}/answer`), { timeout: 40_000, message: "La commande n'a rien affiché" }).toBe(true);
  const link = /http\S+/.exec(readFileSync(`${exchange}/answer`, "utf8"));
  return link![0];
}

/** Ce que fait l'application du téléphone. `shift` donne le code d'une demi-minute voisine. */
export function appCode(key: string, shift = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...key.replaceAll(" ", "")].map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, "0")).join("");
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + shift));
  const hash = createHmac("sha1", bytes).update(counter).digest();
  const start = hash.at(-1)! & 15;
  return String((hash.readUInt32BE(start) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

// ---------- Les écrans, avec des réponses inventées ----------

export interface Session {
  step: string;
  closing: string | null;
  inactiveIn: number | null;
  endsIn: number | null;
}

const signedOut: Session = { step: "SIGNED_OUT", closing: null, inactiveIn: null, endsIn: null };
export const signedIn: Session = { step: "SIGNED_IN", closing: null, inactiveIn: 1800, endsIn: 43_200 };

type Answer = object | null | ((body: Record<string, unknown>) => object | null);
type Answers = Record<string, Answer>;

export class Refused {
  readonly status: number;
  readonly body: object;

  constructor(body: object, status = 422) {
    this.body = body;
    this.status = status;
  }
}

const codes = [
  "7K3M-92QD",
  "H4TX-8WPA",
  "M6RV-3CZN",
  "Q8DY-5JKE",
  "B2WS-7GHF",
  "X9PA-4TMR",
  "C5NE-6VQK",
  "J3ZG-8RDW",
  "T7HF-2XYB",
  "V6QC-9MPS",
];

/** Un dessin de la taille d'un vrai QR code : trois repères, puis des points réguliers. */
function drawing(): { size: number; path: string } {
  const size = 53;
  const corner = (x: number, y: number) => `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
  let path = corner(4, 4) + corner(42, 4) + corner(4, 42);
  for (let y = 4; y < 49; y++) {
    for (let x = 4; x < 49; x++) {
      const inCorner = (x < 12 && y < 12) || (x > 40 && y < 12) || (x < 12 && y > 40);
      if (!inCorner && (x * 7 + y * 11 + x * y) % 5 < 2) {
        path += `M${x} ${y}h1v1h-1z`;
      }
    }
  }
  return { size, path };
}

export const phone = { key: "JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP", qrCode: drawing() };

const usual: Answers = {
  "/api/sign-out": null,
  "/api/session/extend": null,
  "/api/security": {
    passwordChangedAt: "2026-12-21T10:00:00Z",
    phoneLinkedAt: "2026-12-21T10:00:00Z",
    backupCodesLeft: 8,
    backupCodesTotal: 10,
  },
  "/api/security/confirmation": null,
  "/api/security/phone": phone,
  "/api/security/backup-codes": { codes },
  "/api/setup/password": phone,
  "/api/setup/phone": { codes },
};

/** Répond à la place du serveur. L'état de la session se change pendant le test. */
export async function pretend(page: Page, session: Session, answers: Answers = {}): Promise<{ session: Session; sent: string[] }> {
  const state = { session, sent: [] as string[] };
  await page.route(`${admin}/api/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/session") {
      const { closing } = state.session;
      await route.fulfill({ json: { token: "jeton", ...state.session } });
      if (closing) {
        state.session = { ...state.session, closing: null };
      }
      return;
    }
    state.sent.push(path);
    let answer = { ...usual, ...answers }[path];
    if (typeof answer === "function") {
      answer = answer(request.postDataJSON() ?? {});
    }
    if (answer instanceof Refused) {
      await route.fulfill({ status: answer.status, json: answer.body });
    } else if (answer) {
      await route.fulfill({ json: answer });
    } else {
      await route.fulfill({ status: answer === null ? 204 : 404 });
    }
  });
  return state;
}

export async function openSettings(page: Page): Promise<void> {
  await page.goto(`${admin}/connexion`);
  await expect(page.getByRole("heading", { name: "Articles", level: 1 })).toBeVisible();
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) {
    await menu.click();
  }
  await page.getByRole("link", { name: "Réglages" }).click();
  await expect(page.getByRole("button", { name: "Codes de secours" })).toBeVisible();
}

async function openBox(page: Page, line: string): Promise<void> {
  await pretend(page, signedIn);
  await openSettings(page);
  await page.getByRole("button", { name: line }).click();
}

async function confirm(page: Page): Promise<void> {
  const box = page.getByRole("dialog");
  await box.getByLabel("Mot de passe", { exact: true }).fill("un mot de passe assez long");
  await box.getByLabel("Dans l’application Authenticator").fill("123456");
  await box.getByRole("button", { name: "Confirmer" }).click();
}

async function openStep(page: Page, session: Partial<Session>, answers: Answers = {}, path = "/connexion"): Promise<void> {
  await pretend(page, { ...signedOut, ...session }, answers);
  await page.goto(admin + path);
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Chaque écran de l'étape, avec le chemin qui y mène. */
export const screens: Record<string, (page: Page) => Promise<void>> = {
  connexion: (page) => openStep(page, {}),
  "connexion-fausse": async (page) => {
    await openStep(page, {}, { "/api/sign-in/password": new Refused({ problem: "CREDENTIALS", remaining: 4 }) });
    await page.getByLabel("E-mail").fill("harold@example.com");
    await page.getByLabel("Mot de passe", { exact: true }).fill("ce n'est pas le bon");
    await button(page, "Continuer").click();
    await expect(page.getByRole("alert")).toContainText("Il reste 4 essais.");
  },
  inactivite: async (page) => {
    await openStep(page, { closing: "INACTIVITY" });
    await expect(page.getByText("30 minutes sans activité")).toBeVisible();
  },
  code: (page) => openStep(page, { step: "CODE" }),
  "code-faux": async (page) => {
    await openStep(page, { step: "CODE" }, { "/api/sign-in/code": new Refused({ problem: "WRONG_CODE", remaining: 3 }) });
    await page.getByLabel("Dans l’application Authenticator").fill("123456");
    await button(page, "Entrer").click();
    await expect(page.getByRole("alert")).toBeVisible();
  },
  secours: async (page) => {
    await openStep(page, { step: "CODE" });
    await button(page, "Utiliser un code de secours").click();
  },
  ferme: async (page) => {
    const until = new Date();
    until.setHours(14, 30, 0, 0);
    await openStep(page, { step: "CODE" }, { "/api/sign-in/code": new Refused({ problem: "BLOCKED", until: until.toISOString() }) });
    await page.getByLabel("Dans l’application Authenticator").fill("123456");
    await button(page, "Entrer").click();
    await expect(page.getByRole("heading", { name: "Accès fermé" })).toBeVisible();
  },
  "lien-mot-de-passe": (page) => openStep(page, { step: "ACCESS_LINK" }, {}, "/acces"),
  "lien-mot-de-passe-court": async (page) => {
    await openStep(page, { step: "ACCESS_LINK" }, { "/api/setup/password": new Refused({ problem: "TOO_SHORT", missing: 3 }) }, "/acces");
    await page.getByLabel("Nouveau mot de passe").fill("douze signes");
    await button(page, "Continuer").click();
    await expect(page.getByRole("alert")).toBeVisible();
  },
  "lien-telephone": async (page) => {
    await openStep(page, { step: "ACCESS_LINK" }, {}, "/acces");
    await page.getByLabel("E-mail").fill("harold@example.com");
    await page.getByLabel("Nouveau mot de passe").fill("un mot de passe assez long");
    await button(page, "Continuer").click();
    await expect(page.getByRole("img", { name: "QR code" })).toBeVisible();
  },
  "lien-codes": async (page) => {
    await screens["lien-telephone"]!(page);
    await page.getByLabel("Six chiffres").fill("123456");
    await button(page, "Continuer").click();
    await expect(page.getByText(codes[0]!)).toBeVisible();
  },
  "lien-expire": async (page) => {
    await openStep(page, {}, { "/api/access-link": new Refused({ problem: "LINK_EXPIRED" }) }, "/acces#ancien");
    await expect(page.getByRole("heading", { name: "Lien expiré" })).toBeVisible();
  },
  articles: async (page) => {
    await pretend(page, signedIn);
    await page.goto(`${admin}/connexion`);
    await expect(page.getByRole("heading", { name: "Articles", level: 1 })).toBeVisible();
  },
  reglages: async (page) => {
    await pretend(page, signedIn);
    await openSettings(page);
  },
  confirmer: (page) => openBox(page, "Mot de passe"),
  "nouveau-mot-de-passe": async (page) => {
    await openBox(page, "Mot de passe");
    await confirm(page);
    await expect(page.getByRole("dialog", { name: "Nouveau mot de passe" })).toBeVisible();
  },
  "autre-telephone": async (page) => {
    await openBox(page, "Authenticator");
    await confirm(page);
    await expect(page.getByRole("img", { name: "QR code" })).toBeVisible();
  },
  "codes-restants": (page) => openBox(page, "Codes de secours"),
  "dix-codes": async (page) => {
    await openBox(page, "Codes de secours");
    await button(page, "Créer dix codes").click();
    await confirm(page);
    await expect(page.getByText(codes[0]!)).toBeVisible();
  },
  "toujours-la": async (page) => {
    await page.clock.setFixedTime(new Date(2026, 11, 25, 14, 30));
    await pretend(page, { ...signedIn, inactiveIn: 119 });
    await page.goto(`${admin}/connexion`);
    await expect(page.getByRole("dialog")).toBeVisible();
  },
};

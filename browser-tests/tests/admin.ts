import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { type Page, expect, test } from "@playwright/test";
import { blocks } from "./article.ts";

export const admin = process.env.ADMIN_URL ?? "http://admin.localhost:8080";

// ---------- Le vrai serveur ----------

const exchange = "/access-links";

/** Avant tous les tests : efface ce qu'un lancement interrompu a pu laisser. */
export default function cleanExchange(): void {
  for (const file of ["lock", "ask", "answer"]) {
    rmSync(`${exchange}/${file}`, { recursive: true, force: true });
  }
}

const LONGEST_QUEUE = 15 * 60_000;

/** Il n'y a qu'un compte : les tests qui s'y connectent passent l'un après l'autre. L'attente ne compte pas dans la durée du test. */
export async function withAccount(work: () => Promise<void>): Promise<void> {
  const { timeout } = test.info();
  const arrival = Date.now();
  test.setTimeout(timeout + LONGEST_QUEUE);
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
  test.setTimeout(timeout + Date.now() - arrival);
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

interface Answered<T> {
  status: number;
  headers: Record<string, string>;
  body: T;
}

/** Une demande au vrai serveur, faite par la page elle-même : sa session et son jeton sont ceux du navigateur. */
export async function call<T = unknown>(page: Page, path: string, body?: object): Promise<Answered<T>> {
  return ask(page, path, body && { type: "application/json", content: Buffer.from(JSON.stringify(body)) });
}

/** Envoie un fichier comme le fait l'écran Médias. */
export async function send<T = unknown>(page: Page, path: string, name: string, content: Buffer): Promise<Answered<T>> {
  return ask(page, `${path}?name=${encodeURIComponent(name)}`, { type: "application/octet-stream", content });
}

async function ask<T>(page: Page, path: string, body?: { type: string; content: Buffer }): Promise<Answered<T>> {
  return page.evaluate(
    async ([address, type, content]) => {
      const { token } = await (await fetch("/api/session")).json();
      const answer = await fetch(
        address,
        type === null
          ? {}
          : {
              method: "POST",
              headers: { "Content-Type": type, "X-CSRF-TOKEN": token },
              body: Uint8Array.from(atob(content), (letter) => letter.charCodeAt(0)),
            },
      );
      const isJson = answer.headers.get("Content-Type")?.includes("json");
      return { status: answer.status, headers: Object.fromEntries(answer.headers), body: isJson ? await answer.json() : null };
    },
    [path, body?.type ?? null, body?.content.toString("base64") ?? ""] as const,
  );
}

/** Crée le compte puis s'y connecte, sans passer par les écrans : le parcours complet a son propre test. */
export async function signInForReal(page: Page): Promise<{ email: string; password: string }> {
  const link = new URL(await askForLink());
  await page.goto(`${admin}/connexion`);
  // L'écran demande lui-même une session. Deux premières demandes au même instant en ouvriraient deux.
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const step = async <T>(path: string, body: object): Promise<T> => {
    const answer = await call<T>(page, path, body);
    expect(answer.status, `${path} : ${JSON.stringify(answer.body)}`).toBeLessThan(300);
    return answer.body;
  };
  const email = "harold@example.com";
  const password = `Trois pommes ${Date.now()} jaunes`;
  await step("/api/access-link", { token: link.hash.slice(1) });
  const { key } = await step<{ key: string }>("/api/setup/password", { email, password });
  await step("/api/setup/phone", { code: appCode(key) });
  await step("/api/setup/finish", {});
  await step("/api/sign-in/password", { email, password });
  await step("/api/sign-in/code", { code: appCode(key, 1) });
  return { email, password };
}

type Drawing = { width: number; height: number; type: string; colorSpace?: "srgb" | "display-p3"; corner: string; rest: string };

/** Une image inventée, dont le coin en haut à gauche a une autre couleur. */
export async function draw(page: Page, drawing: Drawing): Promise<Buffer> {
  const encoded = await page.evaluate(async ({ width, height, type, colorSpace, corner, rest }) => {
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d", { colorSpace: colorSpace ?? "srgb" })!;
    context.fillStyle = rest;
    context.fillRect(0, 0, width, height);
    context.fillStyle = corner;
    context.fillRect(0, 0, width / 2, height / 2);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95));
    return btoa(String.fromCharCode(...new Uint8Array(await blob!.arrayBuffer())));
  }, drawing);
  return Buffer.from(encoded, "base64");
}

// ---------- Les écrans, avec des réponses inventées ----------

/** Un CV d'essai d'une page vide. */
export function pdf(extra = ""): Buffer {
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${extra} >>`,
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>",
  ];
  let text = "%PDF-1.7\n";
  const places = objects.map((content, i) => {
    const place = text.length;
    text += `${i + 1} 0 obj\n${content}\nendobj\n`;
    return place;
  });
  const start = text.length;
  text += `xref\n0 4\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${text}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`, "latin1");
}

export interface Session {
  step: string;
  closing: string | null;
  inactiveIn: number | null;
  endsIn: number | null;
}

const signedOut: Session = { step: "SIGNED_OUT", closing: null, inactiveIn: null, endsIn: null };
export const signedIn: Session = { step: "SIGNED_IN", closing: null, inactiveIn: 1800, endsIn: 43_200 };

type Answer = object | null | ((body: Record<string, unknown>) => object | null | Promise<object | null>);
/** Une réponse par adresse. « POST /api/images » ne répond qu'à un envoi. */
type Answers = Record<string, Answer>;

export class Refused {
  readonly status: number;
  readonly body: object;

  constructor(body: object, status = 422) {
    this.body = body;
    this.status = status;
  }
}

/** Le réseau est coupé : la demande n'arrive jamais au serveur. */
export const noNetwork = {};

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

/** Une réponse qui n'arrive jamais : l'écran reste pendant l'envoi. */
const never = () => new Promise<null>(() => {});

const picture = (shape: string, width: number, height: number) => {
  const address = `/api/images/files/${shape}-${width}x${height}.svg`;
  return { small: address, large: address, width, height };
};

/** Images inventées : sept descriptions complètes, une à moitié et une vide. */
export const images = [
  ["courbe-apprentissage.png", "courbe", 1600, 1000, "La courbe d’erreur baisse, puis se stabilise.", "The error curve drops, then levels off.", ["Prévision de trafic"]],
  ["ecran-assistant.png", "cadres", 1200, 1500, "L’assistant répond à une question.", "The assistant answers a question.", ["Assistant documentaire", "Accueil"]],
  ["schema-donnees.webp", "cadres", 1800, 900, "Le chemin des données.", "", ["Assistant documentaire"]],
  ["atelier.jpg", "courbe", 1500, 1000, "Une table et des carnets.", "A table and notebooks.", []],
  ["mesures.png", "courbe", 1400, 1400, "Quatre mesures côte à côte.", "Four measures side by side.", ["Tableau de bord"]],
  ["capture-2026-12-20.png", "cadres", 1600, 900, "", "", []],
].map(([name, shape, width, height, french, inEnglish, uses], i) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  name,
  weight: 1_970_000 / (i + 1),
  picture: picture(shape as string, width as number, height as number),
  english: i === 0 ? picture("cadres", width as number, height as number) : null,
  french,
  inEnglish,
  uses,
}));

function pictureFor(path: string): string {
  const [, shape, width, height] = /(\w+)-(\d+)x(\d+)\.svg$/.exec(path)!;
  const line =
    shape === "courbe"
      ? '<path d="M8 14C22 60 40 74 92 78" fill="none" stroke="#1f4fd8" stroke-width="3"/>'
      : '<path d="M10 14h34v26H10zM56 14h34v26H56zM10 56h80v28H10z" fill="#b9c8f2"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0h100v100H0z" fill="#eef2fd"/>${line}</svg>`;
}

const text = (fr = "", en = "") => ({ fr, en });

export const categories = [
  { id: "c0000000-0000-4000-8000-000000000001", name: text("Machine Learning", "Machine learning"), formula: "min Σ(y − ŷ)²", drawing: "LEARNING" },
  { id: "c0000000-0000-4000-8000-000000000002", name: text("Développement", "Development"), formula: "O(n log n)", drawing: "DEVELOPMENT" },
  { id: "c0000000-0000-4000-8000-000000000003", name: text("Finance", "Finance"), formula: "", drawing: "FINANCE" },
];

/** Un projet inventé, traduit en entier. Les tests en changent une copie. */
export const project = {
  id: "a0000000-0000-4000-8000-000000000001",
  version: 4,
  status: "ONLINE",
  online: true,
  homePlace: 1,
  addresses: { french: "/fr/realisations/prevision-de-trafic", english: "/en/work/traffic-forecast" },
  missing: [] as { field: string; language: "FRENCH" | "ENGLISH" }[],
  changedAt: "2026-12-25T10:00:00Z",
  content: {
    title: text("Prévision de trafic", "Traffic forecast"),
    phrase: text("Le trafic de demain, station par station.", "Tomorrow’s traffic, station by station."),
    categories: [categories[0]!.id],
    month: "2026-10",
    duration: text("6 semaines", "6 weeks"),
    role: text("Seul", "On my own"),
    part: text(),
    technologies: "Python, PostgreSQL",
    demo: "",
    code: "https://example.com/trafic",
    image: images[0]!.id as string | null,
    problem: text("Les agents partent [[sans prévision]].\n\nLe matin, il est trop tard pour changer le plan.", "Teams leave [[without a forecast]].\n\nIn the morning, it is too late to change the plan."),
    steps: [
      { title: text("Nettoyer", "Clean"), text: text("Les mesures impossibles sont écartées.", "Impossible readings are removed."), formula: "" },
      { title: text("Prévoir", "Forecast"), text: text("Un modèle apprend les trajets de l’année.", "A model learns the year’s journeys."), formula: "y = f(x) + ε" },
    ],
    solution: text("La carte du lendemain est prête à 18 h.", "Tomorrow’s map is ready at 6 p.m."),
    measures: [{ value: text("12 %", "12%"), label: text("d’erreur en moyenne", "average error") }],
    views: [{ image: images[3]!.id as string, caption: text("Le premier essai.", "The first trial."), description: text("Une table et des carnets.", "A table and notebooks.") }],
  },
};

const row = (title: string, status: string, month: string, homePlace: number, category: number, image: string | null = null) => ({
  id: title === "Prévision de trafic" ? project.id : `b0000000-0000-4000-8000-0000000000${title.length}`,
  title,
  categories: [categories[category]!.id],
  status,
  month,
  homePlace,
  image,
  drawing: categories[category]!.drawing,
});

const projects = [
  row("Carnet de dépenses", "DRAFT", "2026-12", 0, 0),
  row("", "DRAFT", "2026-11", 0, 1),
  row("Prévision de trafic", "ONLINE", "2026-10", 1, 0, images[0]!.picture.small),
  row("Un titre bien plus long que les autres, pour voir ce que fait la ligne", "CHANGED", "2026-09", 2, 2),
  row("Comparateur", "ONLINE", "2026-08", 0, 1),
];

export const tags = [
  { id: "70000000-0000-4000-8000-000000000001", name: "Machine Learning", drawing: "LEARNING" },
  { id: "70000000-0000-4000-8000-000000000002", name: "IA", drawing: "INTELLIGENCE" },
  { id: "70000000-0000-4000-8000-000000000003", name: "Finance", drawing: "FINANCE" },
  { id: "70000000-0000-4000-8000-000000000004", name: "Astuces", drawing: "TIPS" },
];

/** Un article inventé, avec tous ses éléments. Les tests en changent une copie. */
export const article = {
  id: "80000000-0000-4000-8000-000000000001",
  version: 4,
  status: "ONLINE",
  online: true,
  content: {
    title: "Comment un modèle apprend de ses erreurs",
    phrase: "Une descente, un pas après l’autre.",
    tags: [tags[0]!.id],
    cover: images[0]!.id as string | null,
    blocks: blocks([images[3]!.id, images[1]!.id, images[2]!.id, images[4]!.id]),
  },
  addresses: { french: "/fr/blog/comment-un-modele-apprend-de-ses-erreurs", english: "/en/blog/comment-un-modele-apprend-de-ses-erreurs" },
  minutes: 3,
  missing: [] as { field: string; language: "FRENCH" }[],
  changedAt: "2026-12-25T10:00:00Z",
};

const articleRow = (id: number, title: string, chosen: number[], status: string, publishedAt: string | null) => ({
  id: id === 1 ? article.id : `80000000-0000-4000-8000-00000000000${id}`,
  title,
  tags: chosen.map((tag) => tags[tag]!.id),
  status,
  publishedAt,
  changedAt: "2026-12-25T10:00:00Z",
  drawing: chosen.length ? tags[chosen[0]!]!.drawing : null,
});

export const articles = [
  articleRow(2, "Ce que l’attention regarde", [1], "DRAFT", null),
  articleRow(3, "", [], "DRAFT", null),
  articleRow(1, article.content.title, [0], "ONLINE", "2026-12-02T09:00:00Z"),
  articleRow(4, "Un titre bien plus long que les autres, pour voir ce que fait la ligne", [2, 0], "CHANGED", "2026-11-18T09:00:00Z"),
  articleRow(5, "Trois raccourcis pour gagner du temps", [3], "ONLINE", "2026-10-05T09:00:00Z"),
];

const skill = (id: number, fr: string, en: string, used = false) => ({
  id: `d0000000-0000-4000-8000-0000000000${10 + id}`,
  name: text(fr, en),
  projects: used ? [project.id] : [],
  article: id === 3 ? article.id : null,
  used,
});

/** Des domaines inventés : le dernier est vide, donc absent du site. */
export const domains = [
  {
    id: "e0000000-0000-4000-8000-000000000001",
    name: text("Données", "Data"),
    formula: "x̄ ± σ",
    skills: [skill(1, "Python", "Python", true), skill(2, "SQL", "SQL", true), skill(3, "Statistiques", "Statistics"), skill(4, "Séries temporelles", "Time series")],
  },
  {
    id: "e0000000-0000-4000-8000-000000000002",
    name: text("Logiciel", "Software"),
    formula: "O(n)",
    skills: [skill(5, "Java et Spring Boot", "Java and Spring Boot"), skill(6, "PostgreSQL", "PostgreSQL", true), skill(7, "Tests", "Testing")],
  },
  { id: "e0000000-0000-4000-8000-000000000003", name: text("Finance", "Finance"), formula: "", skills: [] },
];

/** Un parcours inventé, dans l'ordre du serveur. */
export const milestones = [
  { kind: "INTERNSHIP", title: text("Stage à dater"), description: text(), organisation: "", city: "", start: "", end: "", online: false },
  {
    kind: "EDUCATION",
    title: text("Quatrième année", "Fourth year"),
    description: text("Spécialité données.", "Majoring in data."),
    organisation: "École du Nord",
    city: "",
    start: "2026-09",
    end: "",
    online: true,
  },
  {
    kind: "INTERNSHIP",
    title: text("Stage en données", "Data internship"),
    description: text("Un tableau de bord suivi chaque matin par quarante personnes.", "A dashboard followed every morning by forty people."),
    organisation: "Atelier Nord",
    city: "Lille",
    start: "2026-05",
    end: "2026-08",
    online: true,
  },
  {
    kind: "HACKATHON",
    title: text("Nuit du code", "Code night"),
    description: text("Une application livrée au matin.", "An application delivered by morning."),
    organisation: "Ville de Lille",
    city: "Lille",
    start: "2025-11",
    end: "",
    online: true,
  },
  {
    kind: "INTERNSHIP",
    title: text("Stage de découverte"),
    description: text("Deux mois auprès d’une équipe."),
    organisation: "Atelier Sud",
    city: "",
    start: "2024-12",
    end: "2025-01",
    online: false,
  },
].map((milestone, i) => ({ id: `f0000000-0000-4000-8000-00000000000${i}`, ...milestone }));

/** Les textes inventés que la commande « load-texts » charge aussi dans le site d'essai. */
const loaded: Record<string, Record<string, { fr: string; en: string }>> = JSON.parse(readFileSync(new URL("../texts.json", import.meta.url), "utf8")).pages;

export const sitePage = (id: string) => ({
  id,
  version: 3,
  status: "ONLINE",
  content: { texts: structuredClone(loaded[id]!), searchShown: true },
  missing: [] as { field: string; language: "FRENCH" | "ENGLISH" }[],
  changedAt: "2026-12-25T10:00:00Z",
});

const sitePages = Object.entries({ HOME: "ONLINE", ABOUT: "TO_TRANSLATE", WORK: "CHANGED", BLOG: "ONLINE", CONTACT: "TO_WRITE" }).map(([id, status]) => ({
  id,
  title: status === "TO_WRITE" ? "" : loaded[id]!["top.title"]!.fr,
  status,
}));

/** Cinq messages inventés, du plus récent au plus ancien. */
export const messages = [
  ["Claire Vasseur", "Nordalia Conseil", "Une alternance", "2026-12-23T16:42:00Z", "UNREAD", "fr", "Bonjour Harold,\n\nJ’ai lu votre projet d’assistant documentaire. Nous ouvrons une alternance en ingénierie IA pour septembre 2027, dans l’équipe qui travaille sur la recherche documentaire.\n\nSeriez-vous disponible pour un échange de trente minutes en janvier\u00a0?\n\nClaire Vasseur"],
  ["Idriss Benali", "", "Une question", "2026-12-22T08:15:00Z", "UNREAD", "fr", "Bonjour Harold,\n\nVotre article m’a débloqué, merci."],
  ["Sofia Lindqvist", "Fjordbank", "Un stage", "2026-12-18T10:03:00Z", "READ", "en", "Hi Harold,\n\nWe are looking for an intern in model risk for next summer.\n\nBest regards,\nSofia Lindqvist"],
  ["Marc Oyono", "Atelier Sept", "Un projet", "2026-12-10T14:27:00Z", "ANSWERED", "fr", "Bonjour Harold,\n\nNous classons chaque mois plusieurs centaines de factures à la main."],
  ["Léa Fontanel", "", "Autre\u00a0: une relecture", "2026-12-02T19:51:00Z", "READ", "fr", "Bonjour,\n\nJ’ai repéré une faute de frappe."],
].map(([name, company, subject, receivedAt, status, language, body], i) => ({
  id: `0a000000-0000-4000-8000-00000000000${i}`,
  ...{ name: name!, company: company!, subject: subject!, receivedAt: receivedAt!, status: status!, language: language!, body: body! },
  email: `${name!.split(" ")[0]!.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")}@example.com`,
  eraseAt: receivedAt!.replace("2026", "2027"),
  archived: i === 4,
}));
type Message = (typeof messages)[number];

export const subjects = [["Un stage", "Internship"], ["Une alternance", "Apprenticeship"], ["Un projet", "Project"], ["Une question", "Question"], ["Autre", "Other"]].map(([fr, en], i) => ({
  id: `0b000000-0000-4000-8000-00000000000${i}`,
  name: text(fr, en),
  other: i === 4,
}));

const contact = { email: "bonjour@example.com", linkedin: "https://www.linkedin.com/in/exemple", github: "https://github.com/exemple" };

const cv = { name: "cv-essai.pdf", weight: 219_000, addedAt: "2026-12-20T10:00:00Z" };
/** La copie de la nuit, à 3 h 31 pour le navigateur. */
export const backup = { finishedAt: new Date(2026, 11, 25, 3, 31).toISOString(), weight: 12_300_000, missed: false };
const png = { name: "vacances.png", mimeType: "image/png", buffer: Buffer.from("image") };

const usual: Answers = {
  "/api/articles": articles,
  [`/api/articles/${article.id}`]: article,
  "/api/tags": tags,
  "/api/images": images,
  "/api/categories": categories,
  "/api/projects": projects,
  [`/api/projects/${project.id}`]: project,
  "/api/domains": domains,
  "/api/milestones": milestones,
  "/api/pages": sitePages,
  ...Object.fromEntries(Object.keys(loaded).map((id) => [`/api/pages/${id}`, sitePage(id)])),
  "/api/contact": contact,
  "/api/messages": { messages: messages.filter(({ archived }) => !archived), more: false, none: false },
  "/api/messages/unread": { count: 2 },
  "/api/message-subjects": subjects,
  "/api/cv": cv,
  "/api/backup": backup,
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
    if (path.startsWith("/api/images/files/")) {
      await route.fulfill({ contentType: "image/svg+xml", body: pictureFor(path) });
      return;
    }
    state.sent.push(path);
    const all = { ...usual, ...answers };
    let answer = request.method() === "POST" && `POST ${path}` in all ? all[`POST ${path}`] : all[path];
    if (typeof answer === "function") {
      const isJson = request.headers()["content-type"]?.includes("json");
      answer = await answer(isJson ? request.postDataJSON() : { name: new URL(request.url()).searchParams.get("name") });
    }
    if (answer === noNetwork) {
      await route.abort();
    } else if (answer instanceof Refused) {
      await route.fulfill({ status: answer.status, json: answer.body });
    } else if (answer) {
      await route.fulfill({ json: answer });
    } else {
      await route.fulfill({ status: answer === null ? 204 : 404 });
    }
  });
  return state;
}

/**
 * Essaie de quitter un éditeur sans réseau. Ce clic lance un envoi de plus, et il faut attendre son échec :
 * si le réseau revient avant, l'éditeur ne recommence que cinq secondes plus tard.
 */
export async function leaveOffline(page: Page, section: string): Promise<void> {
  const failure = page.waitForEvent("requestfailed");
  await button(page, section).click();
  await failure;
  await expect(page.locator(".ad-heure")).toHaveText("Non enregistré");
}

/** Ouvre une rubrique par le menu, comme Harold. */
export async function openSection(page: Page, name: string): Promise<void> {
  await page.goto(`${admin}/connexion`);
  await expect(page.getByRole("heading", { name: "Articles", level: 1 })).toBeVisible();
  if (name === "Articles") {
    return;
  }
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) {
    await menu.click();
  }
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

export async function openMedia(page: Page, answers: Answers = {}): Promise<{ session: Session; sent: string[] }> {
  const server = await pretend(page, signedIn, answers);
  await openSection(page, "Médias");
  await expect(page.getByText("10\u00a0Mo au plus")).toBeVisible();
  return server;
}

/** Ouvre un projet dans son éditeur. Le serveur inventé garde ce qu'il reçoit, comme le vrai. */
export async function openProject(page: Page, changes: Partial<typeof project> = {}, answers: Answers = {}) {
  let kept = structuredClone({ ...project, ...changes });
  const path = `/api/projects/${project.id}`;
  const server = await pretend(page, signedIn, {
    [path]: () => kept,
    [`POST ${path}`]: ({ content, homePlace }) => {
      kept = { ...kept, content: content as typeof project.content, homePlace: homePlace as number, version: kept.version + 1 };
      return kept;
    },
    ...answers,
  });
  // Le vrai serveur renvoie à la connexion une adresse ouverte sans session : on passe par la liste.
  await openSection(page, "Projets");
  await page.getByRole("link", { name: /Prévision de trafic/ }).click();
  await expect(page.getByRole("heading", { name: "La méthode" })).toBeVisible();
  return Object.assign(server, { kept: () => kept });
}

/** Ouvre un article dans son éditeur. Le serveur inventé garde ce qu'il reçoit, comme le vrai. */
export async function openArticle(page: Page, changes: Partial<typeof article> = {}, answers: Answers = {}) {
  let kept = structuredClone({ ...article, ...changes });
  const path = `/api/articles/${article.id}`;
  const server = await pretend(page, signedIn, {
    [path]: () => kept,
    [`POST ${path}`]: ({ content }) => (kept = { ...kept, content: content as typeof article.content, version: kept.version + 1 }),
    [`${path}/publish`]: () => (kept = { ...kept, version: kept.version + 1, status: "ONLINE", online: true }),
    [`${path}/withdraw`]: () => (kept = { ...kept, version: kept.version + 1, status: "DRAFT", online: false }),
    ...answers,
  });
  await openSection(page, "Articles");
  await page.getByRole("link", { name: article.content.title }).click();
  await expect(articleText(page)).toBeVisible();
  return Object.assign(server, { kept: () => kept, blocks: () => kept.content.blocks });
}

/** Le texte d'un article, dans l'éditeur. */
export const articleText = (page: Page) => page.getByRole("textbox", { name: "Texte de l’article" });

/** Un bloc de l'article, par son rang. */
export const block = (page: Page, index: number) => articleText(page).locator("> *:not(.ProseMirror-widget)").nth(index);

/** Ouvre le menu « + » du bloc en cours, puis y choisit un élément. */
export async function addBlock(page: Page, name: string): Promise<void> {
  await page.locator('.ad-poignee[tabindex="0"]').click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

/** Ouvre l'éditeur d'une page. Le serveur inventé garde ce qu'il reçoit, comme le vrai. */
export async function openPage(page: Page, id: string, name: string, changes: Partial<ReturnType<typeof sitePage>> = {}, answers: Answers = {}) {
  let kept = { ...sitePage(id), ...changes };
  const server = await pretend(page, signedIn, {
    [`/api/pages/${id}`]: () => kept,
    [`POST /api/pages/${id}`]: ({ content }) => {
      kept = { ...kept, content: content as typeof kept.content, version: kept.version + 1, status: "CHANGED" };
      return kept;
    },
    [`/api/pages/${id}/publish`]: () => (kept = { ...kept, version: kept.version + 1, status: "ONLINE" }),
    ...answers,
  });
  await openSection(page, "Pages");
  await page.getByRole("link", { name }).last().click();
  await expect(page.getByRole("heading", { name: "Dans Google" })).toBeVisible();
  return Object.assign(server, { kept: () => kept });
}

/** Ouvre un message. Le serveur inventé garde son état, comme le vrai. */
export async function openLetter(page: Page, changes: Partial<Message> = {}, answers: Answers = {}) {
  let kept: Message = { ...messages[0]!, ...changes };
  const path = `/api/messages/${kept.id}`;
  const change = (part: Partial<Message>) => (kept = { ...kept, ...part });
  const server = await pretend(page, signedIn, {
    "/api/messages": () => ({ messages: [kept], more: false, none: false }),
    [`${path}/open`]: () => change({ status: kept.status === "UNREAD" ? "READ" : kept.status }),
    [`${path}/answered`]: ({ answered }) => change({ status: answered ? "ANSWERED" : "READ" }),
    [`${path}/archived`]: ({ archived }) => change({ archived: archived as boolean }),
    [`${path}/delete`]: null,
    ...answers,
  });
  await openSection(page, "Messages");
  await page.locator(".ad-liste a").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(kept.name);
  return Object.assign(server, { kept: () => kept });
}

export async function openProfile(page: Page, tab: string, answers: Answers = {}): Promise<{ session: Session; sent: string[] }> {
  const server = await pretend(page, signedIn, answers);
  await openSection(page, "Profil");
  await button(page, tab).click();
  return server;
}

export async function openSettings(page: Page): Promise<void> {
  await openSection(page, "Réglages");
  await expect(page.getByRole("button", { name: "Codes de secours" })).toBeVisible();
}

export async function openBox(page: Page, line: string, answers: Answers = {}): Promise<void> {
  await pretend(page, signedIn, answers);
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
    await openSection(page, "Articles");
    await expect(page.getByText("2 décembre 2026")).toBeVisible();
  },
  "articles-premier-jour": async (page) => {
    await pretend(page, signedIn, { "/api/articles": [] });
    await openSection(page, "Articles");
    await expect(page.getByText("Aucun article pour l’instant.")).toBeVisible();
  },
  "article-nouveau": async (page) => {
    await screens["articles-premier-jour"]!(page);
    await button(page, "Écrire").click();
    await expect(page.getByPlaceholder("Titre", { exact: true })).toBeVisible();
    await expect(articleText(page)).toBeVisible();
  },
  article: async (page) => {
    await openArticle(page);
    await expect(page.locator(".ad-courbes svg")).toBeVisible();
  },
  "article-menu": async (page) => {
    await openArticle(page);
    await block(page, 0).click({ position: { x: 5, y: 15 } });
    await page.locator('.ad-poignee[tabindex="0"]').click();
    await expect(page.getByRole("menuitem", { name: "Descendre" })).toBeVisible();
  },
  "article-barre": async (page) => {
    await openArticle(page);
    await block(page, 0).locator("p").first().dblclick({ position: { x: 12, y: 12 } });
    await expect(page.getByRole("toolbar", { name: "Mise en forme" })).toBeVisible();
  },
  "article-definition": async (page) => {
    await openArticle(page);
    await block(page, 0).locator("dfn").click();
    await expect(page.getByRole("dialog", { name: "Définition" })).toBeVisible();
  },
  "article-lien": async (page) => {
    await screens["article-barre"]!(page);
    await button(page, "Lien").click();
    await page.getByLabel("Adresse").fill("example");
    await button(page, "Ajouter").click();
    await expect(page.getByRole("alert")).toBeVisible();
  },
  "article-formule": async (page) => {
    await openArticle(page);
    await button(page, "Modifier la formule").click();
    await page.getByLabel("Formule, avec les boutons ou en LaTeX").fill("x = \\frac{1");
    await expect(page.getByRole("alert")).toHaveText(/une accolade \} n’est pas fermée/);
  },
  "article-formule-phrase": async (page) => {
    await openArticle(page);
    await block(page, 2).locator("[data-inline]").click();
    await expect(button(page, "Retirer la formule")).toBeVisible();
  },
  "article-graphique": async (page) => {
    await openArticle(page);
    await button(page, "Modifier le graphique").click();
    await expect(button(page, "Coller un tableau")).toBeVisible();
  },
  "article-tableau": async (page) => {
    await openArticle(page);
    await page.getByLabel("Colonne, ligne 1").click();
    await expect(button(page, "Ajouter une ligne")).toBeVisible();
  },
  "article-images": async (page) => {
    await openArticle(page);
    await page.getByLabel("Nom de l’image 1").click();
    await expect(button(page, "Revenir à une seule image")).toBeVisible();
  },
  "article-manques": async (page) => {
    const missing = ["cover.description", "tags", "blocks.3.spoken", "blocks.5.pictures", "blocks.7.spoken"].map((field) => ({ field, language: "FRENCH" as const }));
    await openArticle(page, { missing });
    await button(page, "Mettre à jour").click();
    await expect(page.getByRole("dialog", { name: "Il manque 5 éléments" })).toBeVisible();
  },
  "article-publier": async (page) => {
    await openArticle(page, { status: "DRAFT", online: false });
    await button(page, "Publier").click();
    await expect(page.getByRole("dialog", { name: "Publier cet article" })).toBeVisible();
  },
  "article-retirer": async (page) => {
    await openArticle(page);
    await button(page, "Retirer du site").click();
    await expect(page.getByRole("dialog", { name: "Retirer cet article du site" })).toBeVisible();
  },
  etiquettes: async (page) => {
    await openBox(page, "Étiquettes du blog");
    await expect(page.getByRole("dialog", { name: "Étiquettes du blog" })).toBeVisible();
  },
  "etiquettes-dessin": async (page) => {
    await screens.etiquettes!(page);
    await button(page, "Changer le dessin de Finance").click();
    await expect(page.getByRole("dialog", { name: "Choisir un dessin" })).toBeVisible();
  },
  messages: async (page) => {
    await pretend(page, signedIn);
    await openSection(page, "Messages");
    await expect(page.getByRole("link", { name: /Marc Oyono/ })).toBeVisible();
    // « Hier » deviendrait une date demain : la photo ne doit pas changer.
    await page.locator(".ad-ligne--message .ad-ligne-etat").evaluateAll((dates) => dates.forEach((date) => date.textContent !== "Répondu" && (date.textContent = "18 déc.")));
  },
  "messages-premier-jour": async (page) => {
    await pretend(page, signedIn, { "/api/messages": { messages: [], more: false, none: true }, "/api/messages/unread": { count: 0 } });
    await openSection(page, "Messages");
    await expect(page.getByText("Aucun message pour l’instant.")).toBeVisible();
  },
  message: async (page) => {
    await openLetter(page);
  },
  "message-repondu": async (page) => {
    await openLetter(page, { status: "ANSWERED" });
    await expect(page.locator(".ad-cachet")).toContainText("répondu");
  },
  "message-supprimer": async (page) => {
    await openLetter(page);
    await button(page, "Supprimer").click();
    await expect(page.getByRole("dialog", { name: "Supprimer ce message" })).toBeVisible();
  },
  objets: async (page) => {
    await openBox(page, "Objets du formulaire");
    await expect(page.getByRole("dialog", { name: "Objets du formulaire" })).toBeVisible();
  },
  "objets-trop": async (page) => {
    await screens.objets!(page);
    for (const [french, english] of [["Une conférence", "Talk"], ["Un cours", "Class"]]) {
      await button(page, "Ligne").click();
      await page.locator(".ad-boite input:focus").fill(french!);
      await page.locator(".ad-boite li:has(input:focus) input[name=english]").fill(english!);
    }
    await button(page, "Enregistrer").click();
    await expect(page.getByRole("alert")).toHaveText("Gardez six objets au plus, «\u00a0Autre\u00a0» compris. Il y en a sept.");
  },
  reglages: async (page) => {
    await pretend(page, signedIn);
    await openSettings(page);
  },
  sauvegarde: async (page) => {
    await page.clock.setFixedTime(new Date(2026, 11, 25, 14, 30));
    await openBox(page, "Sauvegarde");
    await expect(page.getByRole("dialog", { name: "Sauvegarde" })).toBeVisible();
  },
  "sauvegarde-manquee": async (page) => {
    await page.clock.setFixedTime(new Date(2026, 11, 25, 14, 30));
    await openBox(page, "Sauvegarde", { "/api/backup": { ...backup, finishedAt: new Date(2026, 11, 24, 3, 31).toISOString(), missed: true } });
    await expect(page.getByRole("dialog", { name: "Sauvegarde" })).toContainText("Aucune copie n’a réussi depuis le 24 décembre à 3 h 31.");
  },
  "connexion-coupee": async (page) => {
    await openStep(page, {}, { "/api/sign-in/password": new Refused({ problem: "CLOSED" }) });
    await page.getByLabel("E-mail").fill("harold@example.com");
    await page.getByLabel("Mot de passe", { exact: true }).fill("un mot de passe juste");
    await button(page, "Continuer").click();
    await expect(page.getByRole("alert")).toContainText("L’administration est fermée.");
  },
  medias: async (page) => {
    await openMedia(page);
  },
  "medias-premier-jour": async (page) => {
    await openMedia(page, { "/api/images": [] });
    await expect(page.getByText("Aucune image pour l’instant.")).toBeVisible();
  },
  "medias-envoi": async (page) => {
    await openMedia(page, { "POST /api/images": never });
    await page.locator("input[type=file]").setInputFiles(["premiere-image.png", "une-image-au-nom-vraiment-tres-long-2026.jpg"].map((name) => ({ ...png, name })));
    await expect(page.getByText("En attente")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(2);
  },
  "medias-refus": async (page) => {
    const reasons: Record<string, object> = {
      "panorama.png": { problem: "TOO_MANY_PIXELS", count: 64_000_000 },
      "capture.jpg": { problem: "NOT_AN_IMAGE" },
      "schema.svg": { problem: "NOT_AN_IMAGE" },
    };
    await openMedia(page, { "POST /api/images": ({ name }) => new Refused(reasons[name as string]!) });
    await page.locator("input[type=file]").setInputFiles([
      { ...png, name: "atelier.jpg", buffer: Buffer.alloc(14 * 1024 * 1024) },
      ...Object.keys(reasons).map((name) => ({ ...png, name })),
    ]);
    await expect(page.getByRole("alert").getByRole("listitem")).toHaveCount(4);
  },
  image: async (page) => {
    await openMedia(page);
    await button(page, "atelier.jpg").click();
    await expect(page.getByRole("dialog")).toBeVisible();
  },
  "image-sans-description": async (page) => {
    await openMedia(page);
    await button(page, "capture-2026-12-20.png, description à écrire").click();
    await expect(page.getByRole("dialog")).toBeVisible();
  },
  "image-remplacer": async (page) => {
    await openMedia(page);
    await button(page, "ecran-assistant.png").click();
    await button(page, "Remplacer").click();
    await expect(page.getByRole("dialog", { name: "Remplacer cette image" })).toBeVisible();
  },
  "image-utilisee": async (page) => {
    await openMedia(page);
    await button(page, "ecran-assistant.png").click();
    await button(page, "Supprimer").click();
    await expect(page.getByRole("dialog", { name: "Cette image est utilisée" })).toBeVisible();
  },
  cv: async (page) => {
    await openBox(page, "CV");
    await expect(page.getByRole("dialog", { name: "CV" })).toBeVisible();
  },
  "cv-envoi": async (page) => {
    await openBox(page, "CV", { "POST /api/cv": never });
    await page.locator("input[type=file]").setInputFiles({ name: "cv-2027.pdf", mimeType: "application/pdf", buffer: Buffer.from("cv") });
    await expect(page.getByRole("progressbar", { name: "cv-2027.pdf" })).toBeVisible();
  },
  "cv-refus": async (page) => {
    await openBox(page, "CV", { "POST /api/cv": new Refused({ problem: "PDF_WITH_SCRIPT" }) });
    await page.locator("input[type=file]").setInputFiles({ name: "cv-2027.pdf", mimeType: "application/pdf", buffer: Buffer.from("cv") });
    await expect(page.getByRole("alert")).toContainText("Le CV actuel reste sur le site.");
  },
  projets: async (page) => {
    await pretend(page, signedIn);
    await openSection(page, "Projets");
    await expect(page.getByText("Comparateur")).toBeVisible();
  },
  "projets-premier-jour": async (page) => {
    await pretend(page, signedIn, { "/api/projects": [] });
    await openSection(page, "Projets");
    await expect(page.getByText("Aucun projet pour l’instant.")).toBeVisible();
  },
  "projet-nouveau": async (page) => {
    await page.clock.setFixedTime(new Date(2026, 11, 25, 14, 30));
    await screens["projets-premier-jour"]!(page);
    await button(page, "Ajouter").click();
    await expect(page.getByPlaceholder("Titre du projet")).toBeVisible();
  },
  projet: async (page) => {
    await openProject(page);
  },
  "projet-a-traduire": async (page) => {
    const content = structuredClone(project.content);
    content.phrase.en = content.steps[1]!.text.en = content.solution.en = "";
    const missing = ["phrase", "steps.1.text", "solution"].map((field) => ({ field, language: "ENGLISH" as const }));
    await openProject(page, { content, missing, status: "CHANGED" });
    await page.getByRole("button", { name: /^English.*3 à traduire$/ }).click();
  },
  "projet-manques": async (page) => {
    await screens["projet-a-traduire"]!(page);
    await button(page, "Mettre à jour").click();
    await expect(page.getByRole("dialog", { name: "Il manque 3 éléments" })).toBeVisible();
  },
  "projet-publier": async (page) => {
    await openProject(page, { status: "DRAFT", online: false });
    await button(page, "Publier").click();
    await expect(page.getByRole("dialog", { name: "Publier ce projet" })).toBeVisible();
  },
  "projet-hors-ligne": async (page) => {
    await openProject(page, {}, { [`POST /api/projects/${project.id}`]: noNetwork });
    await page.getByLabel("Titre", { exact: true }).fill("Un autre titre");
    await expect(page.getByRole("alert")).toContainText("Pas de réseau.");
  },
  "projet-ailleurs": async (page) => {
    const refused = new Refused({ problem: "CHANGED_ELSEWHERE", changedAt: new Date(2026, 11, 25, 14, 32).toISOString() }, 409);
    await openProject(page, {}, { [`POST /api/projects/${project.id}`]: refused });
    await page.getByLabel("Titre", { exact: true }).fill("Un autre titre");
    await expect(page.getByRole("dialog", { name: "Ce projet a changé ailleurs" })).toBeVisible();
  },
  "choisir-image": async (page) => {
    await openProject(page);
    await button(page, "Changer").click();
    await expect(page.getByRole("dialog", { name: "Choisir une image" })).toBeVisible();
  },
  categories: async (page) => {
    await openBox(page, "Catégories des projets");
    await expect(page.getByRole("dialog", { name: "Catégories des projets" })).toBeVisible();
  },
  "categories-dessin": async (page) => {
    await screens.categories!(page);
    await button(page, "Changer le dessin de Finance").click();
    await expect(page.getByRole("dialog", { name: "Choisir un dessin" })).toBeVisible();
  },
  profil: async (page) => {
    await openProfile(page, "Compétences");
    await expect(page.getByText("Vide, donc absent du site.")).toBeVisible();
  },
  "profil-premier-jour": async (page) => {
    await openProfile(page, "Compétences", { "/api/domains": [], "/api/milestones": [] });
    await expect(page.getByText("Aucune compétence pour l’instant.")).toBeVisible();
  },
  competence: async (page) => {
    await openProfile(page, "Compétences");
    await page.getByRole("button", { name: "Python" }).click();
    await expect(page.getByRole("dialog", { name: "Python" })).toBeVisible();
  },
  experiences: async (page) => {
    await openProfile(page, "Expériences");
    await expect(page.getByText("Mai à août 2026")).toBeVisible();
  },
  experience: async (page) => {
    await screens.experiences!(page);
    await page.getByRole("button", { name: /Stage en données/ }).click();
    await expect(page.getByRole("dialog", { name: "Stage en données" })).toBeVisible();
  },
  "experience-a-traduire": async (page) => {
    await screens.experiences!(page);
    await page.getByRole("button", { name: /Stage de découverte/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "English" }).click();
  },
  "experience-retirer": async (page) => {
    await screens.experience!(page);
    await button(page, "Retirer du site").click();
    await expect(page.getByRole("dialog", { name: "Retirer cette expérience du site" })).toBeVisible();
  },
  formation: async (page) => {
    await openProfile(page, "Formations");
    await button(page, "Ajouter").click();
    await expect(page.getByRole("dialog", { name: "Nouvelle formation" })).toBeVisible();
  },
  pages: async (page) => {
    await pretend(page, signedIn);
    await openSection(page, "Pages");
    await expect(page.getByText("À traduire")).toBeVisible();
  },
  page: async (page) => {
    await openPage(page, "HOME", "Accueil");
  },
  "page-a-traduire": async (page) => {
    const { content } = sitePage("ABOUT");
    content.texts["story.text"]!.en = content.texts["values.sharing"]!.en = "";
    const missing = ["story.text", "values.sharing"].map((field) => ({ field, language: "ENGLISH" as const }));
    await openPage(page, "ABOUT", "À propos", { content, missing, status: "TO_TRANSLATE" });
    await page.getByRole("button", { name: /^English.*2 à traduire$/ }).click();
  },
  "reglages-premier-jour": async (page) => {
    await pretend(page, signedIn, { "/api/cv": null, "/api/domains": [], "/api/contact": { email: "", linkedin: "", github: "" } });
    await openSettings(page);
    await expect(page.getByText("À écrire")).toHaveCount(3);
  },
  "e-mail-affiche": async (page) => {
    await openBox(page, "E-mail affiché", { "POST /api/contact": new Refused({ problem: "NOT_AN_EMAIL" }) });
    await page.getByLabel("Adresse").fill("bonjour@example");
    await button(page, "Enregistrer").click();
    await expect(page.getByRole("alert")).toBeVisible();
  },
  domaines: async (page) => {
    await openBox(page, "Domaines de compétences");
    await expect(page.getByRole("dialog", { name: "Domaines de compétences" })).toBeVisible();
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

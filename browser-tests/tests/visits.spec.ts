import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";
import { admin, openSection, signInForReal, withAccount } from "./admin.ts";

// Le vrai Umami, avec sa base. Les adresses de connexion et les sites d'origine sont inventés.
const door = "http://mesures.localhost:8090";
const site = "http://localhost:8080";
const umami = "http://umami-tests:3000";
const website = "6d2f0f3c-7c7e-4a53-9f0e-2f1f5d2b8a10";
const browser = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

/** La première visite que reçoit Umami lui prend plusieurs secondes. */
const arrival = { timeout: 20_000 };

/** Tout ce que contient la base d'Umami, tel qu'elle l'a écrit. */
async function database(): Promise<string> {
  const id = randomUUID();
  const answer = `/visits-answers/answer-${id}`;
  writeFileSync(`/visits-answers/ask-${id}`, "");
  await expect.poll(() => existsSync(answer), { timeout: 15_000 }).toBe(true);
  const text = readFileSync(answer, "utf8");
  rmSync(answer);
  return text;
}

/** Les colonnes d'une table remplies au moins une fois, dans l'ordre de l'alphabet. */
function filled(content: string, table: string): string[] {
  const names = new Set<string>();
  for (const [, columns, values] of content.matchAll(new RegExp(`^INSERT INTO public\\.${table} \\((.+?)\\) VALUES \\((.+)\\);$`, "gm"))) {
    const row = values!.split(", ");
    const keys = columns!.split(", ");
    expect(row).toHaveLength(keys.length);
    keys.forEach((key, i) => row[i] !== "NULL" && names.add(key));
  }
  return [...names].sort();
}

/** Envoie une visite au serveur sans passer par une page, comme le ferait un programme. */
async function visit(request: APIRequestContext, form: Record<string, string>, headers: Record<string, string> = {}): Promise<void> {
  const answer = await request.post(`${site}/visits`, { form, headers: { Origin: site, "User-Agent": browser, "X-Forwarded-For": "82.64.10.42", ...headers } });
  expect(answer.status()).toBe(204);
}

/** Les visites que la page envoie, dans l'ordre. */
function follow(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => request.url().endsWith("/visits") && sent.push(request.postData() ?? ""));
  return sent;
}

test("L-04, R-24 : la base d'Umami garde la page, le pays, le site d'origine et le CV, et rien d'autre", async ({ request }) => {
  const from = `${randomUUID()}.example`;
  await visit(request, { page: "/fr/a-propos", from: `www.${from}` });
  await visit(request, { page: "/fr/contact", from, cv: "" });
  let content = "";
  await expect.poll(async () => (content = await database()).split(from).length - 1, arrival).toBe(2);

  const lines = content.split("\n");
  // Le site transmet chaque visite sans attendre la précédente : leur ordre peut changer.
  const event = (path: string) => lines.find((line) => line.includes(from) && line.includes(`'${path}'`));
  expect(event("/fr/a-propos")).not.toContain("'cv'");
  expect(event("/fr/contact")).toContain("'cv'");
  expect(lines.some((line) => line.startsWith("INSERT INTO public.session ") && line.includes("'FR'"))).toBe(true);
  // Une colonne remplie en plus, comme la largeur de l'écran ou la langue, serait une information en plus.
  expect(filled(content, "session")).toEqual(["country", "created_at", "session_id", "website_id"]);
  expect(filled(content, "website_event")).toEqual([
    ...["created_at", "event_id", "event_name", "event_type", "hostname", "referrer_domain", "session_id", "url_path", "visit_id", "website_id"],
  ]);
  // Ni l'adresse, même coupée, ni le navigateur, ni une région ou une ville : dans aucune table.
  // Les adresses des pages sont mises à part : un article d'essai peut s'appeler « article-de-firefox ».
  const besidesPages = content.replace(/'\/(fr|en)(\/[a-z0-9-]+)*'/g, "'page'");
  for (const secret of ["82.64.10", "Firefox", "Gecko", "firefox", "Linux", "desktop", "FR-"]) {
    expect(besidesPages, secret).not.toContain(secret);
  }
});

test("Fiche 8 : un robot, une page inventée ou un autre site ne gonflent pas les chiffres", async ({ request }) => {
  const [robot, invented, other, person] = Array.from({ length: 4 }, () => `${randomUUID()}.example`) as [string, string, string, string];
  await visit(request, { page: "/fr", from: robot }, { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" });
  await visit(request, { page: "/fr/inconnue", from: invented });
  await visit(request, { page: "/fr", from: other }, { Origin: "https://exemple.fr" });
  await visit(request, { page: "/fr", from: person });
  let content = "";
  await expect.poll(async () => (content = await database()).includes(person), arrival).toBe(true);
  for (const refused of [robot, invented, other]) {
    expect(content).not.toContain(refused);
  }
});

test("R-24 : la même personne, le lendemain, est une nouvelle visite", async ({ request }) => {
  const from = `${randomUUID()}.example`;
  const today = Math.floor(Date.now() / 1000);
  // Umami accepte une date : le site ne la donne jamais, mais elle évite d'attendre demain.
  for (const timestamp of [today - 60, today, today - 86_400]) {
    const payload = { website, hostname: "site", url: "/fr", referrer: `https://${from}/`, ip: "82.64.11.0", browser: "", os: "", device: "", timestamp };
    expect((await request.post(`${umami}/api/send`, { data: { type: "event", payload }, headers: { "User-Agent": browser } })).status()).toBe(200);
  }
  const events = (await database()).split("\n").filter((line) => line.includes(from));
  expect(events).toHaveLength(3);
  const visitors = events.map((line) => /VALUES \('[^']+', '[^']+', '([^']+)'/.exec(line)![1]);
  expect(visitors[1]).toBe(visitors[0]);
  expect(visitors[2]).not.toBe(visitors[0]);
});

test("L-04, S-02 : une page vue part une fois affichée, un retour en arrière et le CV aussi", async ({ page }) => {
  const sent = follow(page);
  await page.goto("/fr", { referer: "https://www.linkedin.com/in/quelqu-un?nom=secret" });
  await expect.poll(() => sent).toEqual(["page=%2Ffr&from=www.linkedin.com"]);
  await page.getByRole("navigation").getByRole("link", { name: "Réalisations" }).first().click();
  await expect.poll(() => sent.slice(1)).toEqual(["page=%2Ffr%2Frealisations&from="]);
  await page.goBack();
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[2]).toMatch(/^page=%2Ffr&from=/);

  // Le site d'essai n'a pas de CV : ce lien est le même que celui des pages.
  await page.route("**/cv", (route) => route.fulfill({ status: 204 }));
  await page.evaluate(() => document.querySelector("main")!.insertAdjacentHTML("afterbegin", '<a href="/cv" download>Essai <b>CV</b></a>'));
  await page.getByText("CV", { exact: true }).first().dispatchEvent("click");
  await expect.poll(() => sent.at(-1)).toBe("page=%2Ffr&cv=");
  expect(sent).toHaveLength(4);
  expect(await page.context().cookies()).toEqual([]);
});

/** Laisse à une page le temps d'envoyer sa visite, puis vérifie qu'elle n'a rien envoyé. */
async function staysSilent(page: Page, sent: string[], steps: (() => Promise<unknown>)[]): Promise<void> {
  for (const step of steps) {
    await step();
    await page.waitForLoadState("load");
    await page.waitForTimeout(150);
  }
  expect(sent).toEqual([]);
}

test("R-25 : après un refus, rien ne part, même en changeant de page ou en revenant en arrière", async ({ page }) => {
  await page.goto("/fr/politique-de-confidentialite");
  await page.getByRole("button", { name: "Ne pas compter mes visites" }).click();
  const sent = follow(page);
  await staysSilent(page, sent, [() => page.goto("/fr"), () => page.goto("/en/work"), () => page.goBack(), () => page.reload()]);
});

test("R-25 : un navigateur qui demande à ne pas être suivi n'envoie rien", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true, configurable: true }));
  const sent = follow(page);
  await staysSilent(page, sent, [() => page.goto("/fr"), () => page.goto("/fr/blog")]);
});

test("R-10 : « Voir le site » marque l'appareil de Harold, et ses visites ne partent plus", async ({ page }) => {
  const sent = follow(page);
  await staysSilent(page, sent, [() => page.goto("/#sans-compter"), () => page.goto("/fr/blog")]);
  await page.goto("/#sans-compter");
  // L'adresse redevient celle de tout le monde : il peut la copier.
  await expect(page).toHaveURL(/\/fr$/);
  await page.goto("/fr/politique-de-confidentialite");
  await expect(page.locator("[data-visits]").getByRole("status")).toHaveText("Vos visites ne sont plus comptées dans ce navigateur.");
});

test("R-24 : la page introuvable et celle des composants n'envoient rien", async ({ page }) => {
  const sent = follow(page);
  await staysSilent(page, sent, [() => page.goto("/fr/inconnue"), () => page.goto("/fr/composants")]);
});

test("U-13, SEC-19 : Harold ouvre Umami depuis Réglages, en lecture seule, et il se ferme avec sa session", async ({ page, context, browser: engine }) => {
  test.slow();
  await withAccount(async () => {
    await signInForReal(page);
    await openSection(page, "Réglages");
    await page.getByRole("button", { name: /^Visites/ }).click();
    const box = page.getByRole("dialog", { name: "Visites" });
    await expect(box.getByRole("link", { name: "Voir le site" })).toHaveAttribute("href", `${site}/#sans-compter`);

    // Rien ne vient d'ailleurs, et rien n'est refusé par les protections de Caddy.
    const outside: string[] = [];
    const refused: string[] = [];
    context.on("request", (request) => /^https?:/.test(request.url()) && !new URL(request.url()).hostname.endsWith("localhost") && outside.push(request.url()));
    context.on("console", (message) => /Content.Security.Policy|Refused to/i.test(message.text()) && refused.push(message.text()));
    const [measures] = await Promise.all([context.waitForEvent("page"), box.getByRole("link", { name: "Ouvrir Umami" }).click()]);
    await expect(measures).toHaveURL(new RegExp(`^${door}/share/visites`));
    await expect(measures.getByText("Harold").first()).toBeVisible({ timeout: 20_000 });
    await expect(measures.getByText("Visiteurs", { exact: true }).first()).toBeVisible();
    expect(outside).toEqual([]);
    expect(refused).toEqual([]);

    const status = (path: string, method = "GET") => measures.evaluate(async ([path, method]) => (await fetch(path!, { method: method! })).status, [path, method]);
    expect(await status("/api/share/visites")).toBe(200);
    for (const method of ["POST", "PUT", "DELETE"]) {
      expect(await status("/api/share/visites", method), method).toBe(405);
    }

    // Un autre navigateur, avec la même adresse, ne voit rien.
    const stranger = await engine.newContext();
    for (const address of ["/share/visites", "/", "/login", "/api/share/visites", "/_next/static/x.js"]) {
      expect((await stranger.request.get(`${door}${address}`)).status(), address).toBe(404);
    }
    const closed = await stranger.newPage();
    await closed.goto(`${door}/share/visites`);
    await expect(closed.getByRole("heading", { name: "Cette page n’existe pas." })).toBeVisible();
    await expect(closed.getByRole("link", { name: "Retour à l’accueil" })).toHaveAttribute("href", `${admin}/`);
    await stranger.close();

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Se déconnecter" }).first().click();
    await expect(page).toHaveURL(/\/connexion$/);
    expect((await measures.request.get(`${door}/share/visites`)).status()).toBe(404);
  });
});

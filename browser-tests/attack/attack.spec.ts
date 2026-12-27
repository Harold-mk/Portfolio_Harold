import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";
import { admin, article, call, draw, send, signInForReal } from "../tests/admin.ts";
import { fillBlog } from "../tests/blog.ts";
import { fill, sendForReal } from "../tests/contact.ts";
import { languages, pages } from "../tests/pages.ts";
import { fillSite, works } from "../tests/portfolio.ts";
import { type Alert, type Target, alerts, allAlerts, attack, choosePolicies, describeSite, forget, resend, targets, zap } from "./zap.ts";

const site = process.env.SITE_URL!;

const WRONG_PASSWORD = "une phrase fausse, mais assez longue"; // Mot de passe inventé. betterleaks:allow

/** Ces demandes ferment la session ou changent l'accès : elles arrêteraient l'examen. Elles sont attaquées à part. */
const doors = /^POST \/api\/(sign-in|sign-out|access-link|setup|security)/;

/** Chaque page publique, dans les deux langues, comme la verrait un visiteur. */
async function visitSite(page: Page, more: string[]): Promise<void> {
  for (const address of [...pages.flatMap((one) => languages.map((language) => one[language])), ...more, "/sitemap.xml", "/robots.txt", "/fr/page-inventee"]) {
    await page.goto(address);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  }
  for (const path of ["/cv", "/unavailable/css/components.css"]) {
    expect(await page.evaluate((address) => fetch(address).then(({ status }) => status), path), path).toBe(200);
  }
  for (const address of ["/fr/contact", "/en/contact"]) {
    await page.goto(address);
    // Le formulaire marche aussi sans JavaScript : ZAP doit voir cette forme-là, qui répond une page entière.
    await page.evaluate(async (path) => {
      const form = document.querySelector<HTMLFormElement>("[data-form]")!;
      await fetch(path, { method: "POST", body: new URLSearchParams(new FormData(form) as unknown as Record<string, string>) });
    }, address);
  }
  // Deux vrais messages : l'administration en supprimera un.
  for (let i = 0; i < 2; i++) {
    await page.goto("/fr/contact");
    await fill(page);
    await sendForReal(page);
  }
}

/** Une fois chaque action de l'administration, avec des réponses acceptées. */
async function useAdministration(page: Page): Promise<void> {
  const ok = async <T>(path: string, body?: object): Promise<T> => {
    const answer = await call<T>(page, path, body);
    expect(answer.status, `${path} : ${JSON.stringify(answer.body)}`).toBeLessThan(300);
    return answer.body;
  };
  type Named = { id: string };
  type Versioned = Named & { version: number; content: object };

  const picture = await draw(page, { width: 900, height: 600, type: "image/png", corner: "#1f4fd8", rest: "#b9c8f2" });
  const image = (await send<Named>(page, "/api/images", "attaque.png", picture)).body.id;
  await send(page, `/api/images/${image}/file`, "attaque-2.png", picture);
  await send(page, `/api/images/${image}/english`, "attaque-3.png", picture);
  await ok(`/api/images/${image}/english/remove`, {});
  await ok(`/api/images/${image}/description`, { french: "Une image.", english: "A picture." });
  const { picture: files } = (await ok<(Named & { picture: { small: string } })[]>("/api/images")).find(({ id }) => id === image)!;
  expect(await page.evaluate((path) => fetch(path).then(({ status }) => status), files.small)).toBe(200);
  const removed = (await send<Named>(page, "/api/images", "attaque-4.png", picture)).body.id;
  await ok(`/api/images/${removed}/delete`, {});
  await ok("/api/cv");
  await page.evaluate(() => fetch("/api/cv/file"));

  for (const [list, key] of [["tags", "tags"], ["categories", "categories"], ["message-subjects", "subjects"]] as const) {
    await ok(`/api/${list}`, { [key]: await ok<object[]>(`/api/${list}`) });
  }
  await ok("/api/contact", { email: "essai@example.com", linkedin: "https://www.linkedin.com/in/exemple", github: "https://github.com/exemple" });
  await ok("/api/contact");
  await ok("/api/backup");
  await ok("/api/security");
  await ok("/api/session/extend", {});

  for (const kind of ["articles", "projects"] as const) {
    const [first] = await ok<Named[]>(`/api/${kind}`);
    const { content } = await ok<Versioned>(`/api/${kind}/${first!.id}`);
    // Une copie pour chaque action : ZAP en retire une et en supprime une autre pendant qu'il change la troisième.
    const copies: Versioned[] = [];
    for (let i = 0; i < 3; i++) {
      copies.push(await ok<Versioned>(`/api/${kind}`, { content }));
    }
    // La dernière demande acceptée est celle que ZAP attaque : ajouter part d'un contenu court, et modifier du contenu entier, avec le même formulaire.
    const short = Object.fromEntries(Object.entries(content).map(([field, value]) => [field, Array.isArray(value) ? [] : value]));
    const { id } = await ok<Named>(`/api/${kind}`, { content: short });
    await ok(`/api/${kind}/${id}/delete`, {});
    const [changed, withdrawn, deleted] = copies as [Versioned, Versioned, Versioned];
    await ok(`/api/${kind}/${withdrawn.id}/publish`, { version: withdrawn.version });
    await ok(`/api/${kind}/${withdrawn.id}/withdraw`, {});
    await ok(`/api/${kind}/${deleted.id}/delete`, {});
    const { version } = await ok<Versioned>(`/api/${kind}/${changed.id}`, { version: changed.version, content, force: true });
    await ok(`/api/${kind}/${changed.id}/publish`, { version });
    await page.goto(`${admin}/${kind === "articles" ? "articles" : "projets"}/${changed.id}`);
    await expect(page.getByRole("textbox").first()).toBeVisible();
    for (const language of languages) {
      await page.goto(`${admin}/${language}/apercu/${kind === "articles" ? "articles" : "projets"}/${changed.id}`);
    }
  }

  const { id: domain, skills } = (await ok<(Named & { skills: (Named & { name: object })[] })[]>("/api/domains"))[0]!;
  await ok("/api/domains", { domains: await ok("/api/domains") });
  await ok(`/api/skills/${skills[0]!.id}`, { domain, name: skills[0]!.name, projects: [], place: 0 });
  await ok(`/api/skills/${skills[1]!.id}/delete`, {});
  const milestones = await ok<Named[]>("/api/milestones");
  await ok(`/api/milestones/${milestones[0]!.id}`, milestones[0]!);
  await ok(`/api/milestones/${milestones[1]!.id}/withdraw`, {});
  await ok(`/api/milestones/${milestones[2]!.id}/delete`, {});

  for (const { id } of await ok<Named[]>("/api/pages")) {
    const { version, content } = await ok<Versioned>(`/api/pages/${id}`);
    const saved = await ok<Versioned>(`/api/pages/${id}`, { version, content });
    await call(page, `/api/pages/${id}/publish`, { version: saved.version });
  }

  await ok("/api/messages?filter=ALL&count=50");
  await ok("/api/messages/unread");
  const [message, unwanted] = (await ok<{ messages: Named[] }>("/api/messages?filter=ALL&count=50")).messages;
  await ok(`/api/messages/${unwanted!.id}/delete`, {});
  await ok(`/api/messages/${message!.id}/open`, {});
  await ok(`/api/messages/${message!.id}/answered`, { answered: true });
  await ok(`/api/messages/${message!.id}/archived`, { archived: false });

  for (const screen of ["articles", "projets", "profil", "pages", "medias", "messages", "reglages", `messages/${message!.id}`, "pages/accueil", "fr/apercu/pages/accueil"]) {
    await page.goto(`${admin}/${screen}`);
    await expect(page.locator("h1").first()).toBeVisible();
  }
}

type Row = { id: string; skills?: Row[] };

/** Ce que ZAP peut ajouter mille fois : les articles, les projets, le parcours, les images et les compétences. */
async function additions(page: Page): Promise<string[]> {
  const read = async (kind: string) => {
    const { status, body } = await call<Row[]>(page, `/api/${kind}`);
    // Le site doit répondre pendant toute l'attaque : une seule erreur ici est un défaut, pas un hasard.
    expect(status, `/api/${kind} pendant l'attaque`).toBe(200);
    return body;
  };
  const lists = await Promise.all(["articles", "projects", "milestones", "images"].map(async (kind) => (await read(kind)).map(({ id }) => `/api/${kind}/${id}/delete`)));
  const domains = await read("domains");
  return [...lists.flat(), ...domains.flatMap(({ skills }) => skills!.map(({ id }) => `/api/skills/${id}/delete`))];
}

/** Plusieurs à la fois : ZAP en ajoute lui-même plusieurs par seconde. */
async function erase(page: Page, paths: string[]): Promise<void> {
  await page.evaluate(async (waiting) => {
    const { token } = await (await fetch("/api/session")).json();
    const worker = async () => {
      for (let path = waiting.pop(); path; path = waiting.pop()) {
        await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token }, body: "{}" });
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }, paths);
}

/** Retient ce que le site contient. Rend de quoi effacer ce qui s'y ajoute ensuite. */
async function cleaner(page: Page): Promise<() => Promise<void>> {
  const kept = new Set(await additions(page));
  return async () => erase(page, (await additions(page)).filter((one) => !kept.has(one)));
}

/** Efface sans arrêt ce que ZAP ajoute. Sinon, chaque écriture refait le site avec des milliers de brouillons, et il ne répond plus. */
async function cleanDuring(page: Page, work: () => Promise<void>): Promise<void> {
  const clean = await cleaner(page);
  let isOver = false;
  const cleaning = (async () => {
    while (!isOver) {
      await clean();
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  })();
  await work().finally(() => (isOver = true));
  await cleaning;
  await clean();
}

/**
 * ZAP envoie une condition vraie puis une fausse, et soupçonne la base si les deux réponses diffèrent. Mais une liste change aussi parce que
 * l'attaque y ajoute. Les deux demandes sont donc rejouées au calme : la même réponse, piège mis à part, prouve que la base n'a rien exécuté.
 */
async function isSameAtRest(page: Page, alert: Alert): Promise<boolean> {
  const conditions = /boolean conditions \[(.*)\] and \[(.*)\]/.exec(alert.other)?.slice(1);
  if (!conditions) {
    return false;
  }
  const written = (text: string) => JSON.stringify(text).slice(1, -1);
  const answers: string[] = [];
  const clean = await cleaner(page);
  for (const condition of conditions) {
    const { responseHeader, responseBody } = await resend(alert, (body) => {
      expect(body).toContain(written(alert.attack));
      return body.replace(written(alert.attack), () => written(condition));
    });
    await clean();
    expect(responseHeader).toContain(" 200");
    expect(responseBody, "Le piège est enregistré mot pour mot").toContain(written(condition.trim()));
    answers.push(responseBody.replaceAll(written(condition.trim()), "piège").replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "{id}"));
  }
  return answers[0] === answers[1];
}

/**
 * Une demande de l'accès, envoyée une fois avec une mauvaise réponse. ZAP en retient la session et le jeton, encore bons : son attaque arrive
 * ainsi jusqu'au contrôle du mot de passe ou du code, au lieu de s'arrêter à un jeton périmé.
 */
async function knock(page: Page, path: string, wrong: object, refusal: RegExp): Promise<Target> {
  const { body } = await call<{ problem: string }>(page, path, wrong);
  expect(body.problem, path).toMatch(refusal);
  return { name: `POST ${path}`, method: "POST", url: `${admin}${path}`, body: JSON.stringify(wrong) };
}

/** Les adresses que le code de l'administration déclare. Une adresse oubliée par la visite se voit ainsi. */
function declared(): string[] {
  const found: string[] = [];
  for (const file of readdirSync("/controllers").filter((name) => name.endsWith("Controller.java"))) {
    const code = readFileSync(`/controllers/${file}`, "utf8");
    const base = /@RequestMapping\("([^"]+)"\)/.exec(code)?.[1] ?? "";
    for (const [, method, path] of code.matchAll(/@(Get|Post)Mapping(?:\("([^"]+)"\))?\n/g)) {
      found.push(`${method!.toUpperCase()} ${base}${(path ?? "").replaceAll(/\{\w+\}/g, "{}")}`);
    }
  }
  return found.filter((name) => name.includes(" /api/")).sort();
}

test("SEC-33 : ZAP ne trouve aucune faille grave ni moyenne, sur le site puis dans l'administration ouverte", async ({ browser }) => {
  const context = await describeSite([site, admin]);
  await choosePolicies();

  const inside = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  const outside = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  const stranger = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  const halfway = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  let account = { email: "", password: "" };
  const sent = new Map<string, number>();
  const harmless = new Map<string, string>();
  // D'abord ce qui lit, puis ce qui écrit : ZAP compare deux réponses, et une liste qui change entre les deux passe pour une faille.
  const strike = async (aims: Target[], minutes: number) => {
    const isRead = ({ method }: Target) => method === "GET";
    const adds = ({ name }: Target) => !doors.test(name) && /^POST \/api\/[a-z-]+(\?|$)/.test(name);
    for (const some of [aims.filter(isRead), aims.filter((aim) => !isRead(aim) && !adds(aim)), aims.filter((aim) => !isRead(aim) && adds(aim))]) {
      // Tout est attaqué : la question, les données envoyées et l'adresse. Les cookies se lisent de la même façon partout : les lectures suffisent.
      await zap("ascan/action/setOptionTargetParamsInjectable", { Integer: 1 + 2 + 16 + (some.every(isRead) ? 4 : 0) });
      const work = async () => (await attack(some, context, minutes)).forEach((count, name) => sent.set(name, count));
      await (some.some(adds) && some.some(({ url }) => url.startsWith(admin)) ? cleanDuring(inside, work) : work());
    }
  };

  await test.step("remplir le site et le visiter", async () => {
    account = await signInForReal(inside);
    const projects = await fillSite(inside);
    const texts = await fillBlog(inside, 4);
    await visitSite(outside, [...projects.slice(0, 2).flatMap(({ french, english }) => [french, english]), ...texts.map((one) => (one as unknown as typeof article).addresses.french)]);
    await useAdministration(inside);
  });

  // Toutes les cibles sont lues avant la première attaque : ensuite, ZAP ne sait plus relire les demandes qu'il a lui-même déformées.
  const open = await targets(site, () => true);
  const inner = await targets(admin, (name) => !doors.test(name));
  const entries = await targets(admin, (name) => doors.test(name));

  await test.step("attaquer la porte, comme un inconnu", async () => {
    await halfway.goto(`${admin}/connexion`);
    await stranger.goto(`${admin}/connexion`);
    for (const page of [halfway, stranger]) {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    // Celui-ci connaît le mot de passe, mais pas le code. Le code passe d'abord : après trop d'essais, la porte se ferme quelque temps.
    expect((await call(halfway, "/api/sign-in/password", account)).status).toBe(204);
    const wrongCode = { code: "000000" };
    const wrongPassword = { email: account.email, password: WRONG_PASSWORD };
    const wrongLink = { token: "un-lien-invente" };
    await forget(`${admin}/api/sign-in/code`, wrongCode);
    await forget(`${admin}/api/sign-in/password`, wrongPassword);
    await forget(`${admin}/api/access-link`, wrongLink);
    await strike([await knock(halfway, "/api/sign-in/code", wrongCode, /WRONG_CODE/)], 10);
    // L'attaque est bien arrivée jusqu'au contrôle du code : ses essais ratés ont fermé la porte (SEC-03).
    const password = await knock(stranger, "/api/sign-in/password", wrongPassword, /BLOCKED/);
    // Les écrans du premier accès sont attaqués sans le lien qui les ouvre.
    await strike([password, await knock(stranger, "/api/access-link", wrongLink, /LINK_EXPIRED/), ...entries.filter(({ name }) => name.includes("/setup/"))], 10);
  });

  await test.step("attaquer le site public", async () => {
    expect(open.map(({ name }) => name)).toEqual(expect.arrayContaining(["GET /images/{file}", "GET /cv", "GET /unavailable/css/components.css", "POST /visits", "POST /fr/contact"]));
    await strike(open, 20);
  });

  await test.step("attaquer l'administration, la session ouverte", async () => {
    // Chaque écriture refait toutes les pages du site : neuf projets de moins, et l'examen dure moitié moins.
    for (const { id } of (await call<{ id: string; title: string }[]>(inside, "/api/projects")).body.filter(({ title }) => works.slice(2).some((work) => work.title === title))) {
      await call(inside, `/api/projects/${id}/delete`, {});
    }
    const missing = declared().filter((name) => !doors.test(name) && !inner.some((aim) => aim.name.replaceAll(/\{\w+\}/g, "{}").split("?")[0] === name.replace("/pages/{}", "/pages/HOME")));
    expect(missing, "Chaque adresse de l'administration est attaquée").toEqual([]);
    await strike(inner, 70);
    const { body } = await call<{ step: string }>(inside, "/api/session");
    expect(body.step, "La session est restée ouverte pendant toute l'attaque").toBe("SIGNED_IN");
    for (const alert of (await allAlerts()).filter((one) => one.alert === "SQL Injection")) {
      if (await isSameAtRest(inside, alert)) {
        harmless.set(alert.id, "Rejouées au calme, la condition vraie et la condition fausse donnent la même réponse, et le piège est enregistré mot pour mot : la base n'a rien exécuté. Pendant l'attaque, la liste changeait entre les deux.");
      }
    }
  });

  await test.step("attaquer l'accès, la session ouverte", async () => {
    const wrong = { action: "PASSWORD", password: WRONG_PASSWORD, code: "000000" };
    // Sans une confirmation, la session ouverte ne suffit pas (SEC-05).
    const locked: Target[] = [];
    for (const [path, body] of [["password", { password: WRONG_PASSWORD }], ["phone", {}], ["phone/link", { code: "000000" }], ["backup-codes", {}]] as const) {
      locked.push(await knock(inside, `/api/security/${path}`, body, /CONFIRMATION/));
    }
    await strike(locked, 20);
    // La confirmation ensuite : trop de mauvaises réponses ferment la session. La déconnexion en dernier.
    await strike([await knock(inside, "/api/security/confirmation", wrong, /./)], 20);
    await call(inside, "/api/sign-out", {});
    await strike([{ name: "POST /api/sign-out", method: "POST", url: `${admin}/api/sign-out`, body: "{}" }], 10);
    expect(declared().filter((name) => doors.test(name) && !sent.has(name)), "Chaque adresse de l'accès est attaquée").toEqual([]);
  });

  const found = await alerts(harmless);
  writeFileSync("/report/alerts.json", JSON.stringify({ sent: Object.fromEntries(sent), found }, null, 1));
  const left = found.filter((alert) => ["High", "Medium"].includes(alert.risk) && !alert.why);
  expect(left.map(({ risk, alert, places }) => `${risk} : ${alert} : ${places.slice(0, 5).join(" ; ")}`)).toEqual([]);
});

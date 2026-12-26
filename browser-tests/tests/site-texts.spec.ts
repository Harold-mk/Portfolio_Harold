import { type Page, expect, test } from "@playwright/test";
import { Refused, admin, call, noNetwork, openBox, openPage, screens, signInForReal, sitePage, withAccount } from "./admin.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const box = (page: Page) => page.getByRole("dialog");
const saved = (page: Page) => expect(page.locator(".ad-heure")).toHaveText("Enregistré");

test("A-03, R-19 : la liste dit ce qui reste à faire sur chaque page", async ({ page }) => {
  await screens.pages!(page);
  await expect(page.locator(".ad-ligne-etat")).toHaveText(["", "À traduire", "À mettre à jour", "", "À écrire"]);
  await page.getByRole("link", { name: "Contact" }).click();
  await expect(page).toHaveURL(`${admin}/pages/contact`);
  await expect(page).toHaveTitle("Contact – Administration");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Pages", level: 1 })).toBeVisible();
});

test("A-03 : les textes s'enregistrent seuls, et le site attend « Mettre à jour »", async ({ page }) => {
  const server = await openPage(page, "HOME", "Accueil");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Haut de la page", "Recherche en cours", "Mon projet", "Dans Google"]);
  await field(page, "Texte").fill("Un texte sur\ndeux lignes");
  await saved(page);
  await expect.poll(() => server.kept().content.texts["goal.text"]!.fr).toBe("Un texte sur deux lignes");
  expect(server.sent).not.toContain("/api/pages/HOME/publish");
  await field(page, "Masquée").check();
  await expect(page.getByText("La note «\u00a0ici, votre entreprise\u00a0?\u00a0» sera masquée aussi.")).toBeVisible();
  await button(page, "Mettre à jour").click();
  await expect(page.getByText("Le site est à jour.")).toBeVisible();
  expect(server.kept().content.searchShown).toBe(false);
  expect(server.kept().content.texts["goal.text"]!.en).toBe(sitePage("HOME").content.texts["goal.text"]!.en);
});

/** Choisit au clavier les derniers mots d'un texte. */
async function chooseLast(page: Page, name: string, group: string, words: string) {
  const text = page.locator("section", { has: page.getByRole("heading", { name: group, exact: true }) }).getByRole("textbox", { name, exact: true });
  await text.click();
  await expect(text).toBeFocused();
  await page.keyboard.press("ControlOrMeta+End");
  for (let i = 0; i < words.length; i++) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
  return text;
}

test("A-03 : des mots de l'accueil se surlignent, et ceux de la recherche sortent en gras", async ({ page }) => {
  const server = await openPage(page, "HOME", "Accueil");
  const kept = (field: string) => server.kept().content.texts[field]!.fr;
  await field(page, "Texte").fill("Un texte court");
  const goal = await chooseLast(page, "Texte", "Mon projet", "court");
  await button(page, "Surligner").click();
  await expect(goal.locator("mark")).toHaveText("court");
  await expect.poll(() => kept("goal.text")).toBe("Un texte [[court]]");

  // Un texte remplacé en entier garde son paragraphe, et ses mots se surlignent encore.
  await goal.click();
  await expect(goal).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("Un autre essai");
  await expect(goal.locator("p")).toHaveText("Un autre essai");
  await chooseLast(page, "Texte", "Mon projet", "essai");
  await button(page, "Surligner").click();
  await expect.poll(() => kept("goal.text")).toBe("Un autre [[essai]]");

  // Un seul paragraphe : la touche Entrée ne fait rien.
  await goal.click();
  await expect(goal).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(goal.locator("p")).toHaveCount(1);

  const search = page.locator("section", { hasText: "Recherche en cours" }).getByRole("textbox", { name: "Phrase" });
  await search.fill("Je cherche un stage");
  await chooseLast(page, "Phrase", "Recherche en cours", "stage");
  await button(page, "Mettre en gras").click();
  await expect(search.locator("mark")).toHaveCSS("font-weight", "700");
  await expect.poll(() => kept("search.phrase")).toBe("Je cherche un [[stage]]");
  await chooseLast(page, "Phrase", "Recherche en cours", "stage");
  await button(page, "Retirer le gras").click();
  await expect.poll(() => kept("search.phrase")).toBe("Je cherche un stage");
});

test("A-03 : l'histoire garde ses paragraphes", async ({ page }) => {
  const server = await openPage(page, "ABOUT", "À propos");
  await field(page, "Texte").fill("Un début.\n\nUne suite.");
  await button(page, "Pages").click();
  await expect(page.getByRole("heading", { name: "Pages", level: 1 })).toBeVisible();
  expect(server.kept().content.texts["story.text"]!.fr).toBe("Un début.\n\nUne suite.");
});

test("R-06 : « Mettre à jour » mène au premier texte qui manque, dans sa langue", async ({ page }) => {
  let missing = [{ field: "values.sharing", language: "ENGLISH" }];
  await openPage(page, "ABOUT", "À propos", {}, { "/api/pages/ABOUT/publish": () => new Refused({ problem: "INCOMPLETE", fields: missing }) });
  await button(page, "Mettre à jour").click();
  await expect(page.getByText("Il manque l’anglais.")).toBeVisible();
  await expect(field(page, "Transmission")).toBeFocused();
  await expect(field(page, "Transmission")).toHaveAttribute("lang", "en");
  missing = [{ field: "top.phrase", language: "FRENCH" }];
  await button(page, "Mettre à jour").click();
  await expect(page.getByText("Ce texte est encore vide.")).toBeVisible();
  await expect(field(page, "Phrase")).toBeFocused();
  await expect(field(page, "Phrase")).not.toHaveAttribute("lang", "en");
});

test("Q-05 : deux pages ne peuvent pas avoir la même description", async ({ page }) => {
  await openPage(page, "BLOG", "Blog", {}, { "/api/pages/BLOG/publish": new Refused({ problem: "SAME_DESCRIPTION", uses: ["Contact"] }) });
  await button(page, "Mettre à jour").click();
  await expect(page.getByText("La page «\u00a0Contact\u00a0» a déjà cette description.")).toBeVisible();
  await expect(field(page, "Description")).toBeFocused();
});

test("A-06 : une page changée ailleurs ou sans réseau garde son texte", async ({ page }) => {
  const changedAt = new Date(2026, 11, 25, 14, 32).toISOString();
  let answer: object = noNetwork;
  await openPage(page, "BLOG", "Blog", {}, { "POST /api/pages/BLOG": ({ force, content }) => (force ? { ...sitePage("BLOG"), content } : answer) });
  await field(page, "Phrase").fill("Ma phrase");
  await expect(page.getByRole("alert")).toContainText("Pas de réseau.");
  answer = new Refused({ problem: "CHANGED_ELSEWHERE", changedAt }, 409);
  await expect(box(page)).toContainText("Un autre appareil l’a modifiée à 14\u00a0h\u00a032.", { timeout: 10_000 });
  await button(page, "Garder ma version").click();
  await box(page).getByRole("button", { name: "Garder ma version" }).click();
  await saved(page);
  await expect(field(page, "Phrase")).toHaveValue("Ma phrase");
});

test("A-03, SEC-07 : une coordonnée se change dans sa boîte, et une adresse fausse est expliquée", async ({ page }) => {
  await openBox(page, "GitHub", {
    "POST /api/contact": ({ github }) =>
      github === "https://github.com/autre" ? { email: "", linkedin: "", github } : new Refused({ problem: "NOT_A_LINK" }),
  });
  await expect(field(page, "Adresse")).toHaveValue("https://github.com/exemple");
  await field(page, "Adresse").fill("github.com/autre");
  await page.keyboard.press("Enter");
  await expect(box(page).getByRole("alert")).toHaveText("Cette adresse doit commencer par https://.");
  await expect(field(page, "Adresse")).toBeFocused();
  await field(page, "Adresse").fill("https://github.com/autre");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Le site est à jour.")).toBeVisible();
  await expect(page.getByRole("button", { name: "GitHub" })).toContainText("github.com/autre");
  await expect(page.getByRole("button", { name: "LinkedIn" })).toContainText("À écrire");
});

test("R-19, Q-05, A-03 : la description et le pied de page changent sur le vrai site", async ({ page, browser, browserName }) => {
  test.setTimeout(120_000);
  await withAccount(async () => {
    await signInForReal(page);
    const visitor = await browser.newPage();
    const site = admin.replace("admin.", "");
    const read = async (path: string) => (await visitor.goto(site + path)) && (await visitor.locator("meta[name=description]").getAttribute("content"));
    const description = `Une description de ${browserName}, ${Date.now()}.`;
    await page.goto(`${admin}/pages/blog`);
    await field(page, "Description").fill(description);
    await saved(page);
    expect(await read("/fr/blog")).not.toBe(description);
    await button(page, "Mettre à jour").click();
    await expect(page.getByText("Le site est à jour.")).toBeVisible();
    expect(await read("/fr/blog")).toBe(description);

    await button(page, "Aperçu").click();
    await expect(page.frameLocator("iframe").getByRole("heading", { level: 1 })).toHaveText("Blog");

    // A-06 : l'aperçu de Contact s'essaie, mais son formulaire n'envoie rien.
    await page.goto(`${admin}/pages/contact`);
    await button(page, "Aperçu").click();
    const contact = page.frameLocator("iframe");
    const sendings: string[] = [];
    page.on("request", (request) => request.method() === "POST" && request.url().endsWith("/contact") && sendings.push(request.url()));
    await contact.getByRole("textbox", { name: "Nom" }).fill("Camille Martin");
    await contact.getByRole("textbox", { name: "E-mail" }).fill("camille@example.com");
    await contact.getByRole("radio", { name: "Un projet" }).check();
    await contact.getByRole("textbox", { name: "Message" }).fill("Un essai.");
    await contact.getByRole("button", { name: "Envoyer" }).click();
    await contact.getByRole("textbox", { name: "Message" }).press("Tab");
    await expect(contact.getByRole("textbox", { name: "Nom" })).toHaveValue("Camille Martin");
    await expect(contact.locator("[data-sent]")).toBeHidden();
    expect(sendings).toEqual([]);

    // A-06 : l'aperçu montre la dernière phrase écrite, le site garde l'ancienne.
    const phrase = `Une phrase de ${browserName}, ${Date.now()}.`;
    await page.goto(`${admin}/pages/realisations`);
    await field(page, "Phrase").fill(phrase);
    await button(page, "Aperçu").click();
    const preview = page.frameLocator("iframe");
    await expect(preview.getByText(phrase)).toBeVisible();
    await button(page, "Téléphone").click();
    await expect.poll(() => page.locator("iframe").evaluate((frame) => (frame as HTMLIFrameElement).clientWidth)).toBe(390);
    await page.getByRole("group", { name: "Langue de l’aperçu" }).getByRole("button", { name: "English" }).click();
    await expect(preview.locator("html")).toHaveAttribute("lang", "en");
    await button(page, "Fermer").click();
    await expect(field(page, "Phrase")).toHaveValue(phrase);
    await visitor.goto(`${site}/fr/realisations`);
    await expect(visitor.getByText(phrase)).toHaveCount(0);

    const github = `https://github.com/${browserName}`;
    await page.goto(`${admin}/reglages`);
    await page.getByRole("button", { name: "GitHub" }).click();
    await field(page, "Adresse").fill(github);
    await button(page, "Enregistrer").click();
    await expect(page.getByText("Le site est à jour.")).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByRole("contentinfo").getByRole("link", { name: "GitHub" })).toHaveAttribute("href", github);
    await call(page, "/api/contact", { github: "https://github.com/exemple" });
    await visitor.close();
  });
});

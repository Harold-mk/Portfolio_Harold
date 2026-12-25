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

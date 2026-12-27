import { AxeBuilder } from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { Refused, admin, call, categories, draw, leaveOffline, openProject, project, screens, send, signInForReal, signedIn, withAccount } from "./admin.ts";
import { modes } from "./pages.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const box = (page: Page) => page.getByRole("dialog");
const saved = (page: Page) => expect(page.locator(".ad-heure")).toHaveText("Enregistré");
const address = `${admin}/projets/${project.id}`;

test("A-03 : la liste montre l'état ou la date de chaque projet, et se filtre", async ({ page }) => {
  await screens.projets!(page);
  const lines = page.locator(".ad-liste > li");
  await expect(lines).toHaveCount(5);
  await expect(lines.nth(0)).toContainText("Brouillon");
  await expect(lines.nth(1)).toContainText("Projet sans titre");
  await expect(lines.nth(2)).toContainText("Accueil 1");
  await expect(lines.nth(2)).toContainText("Octobre 2026");
  await expect(lines.nth(3)).toContainText("À mettre à jour");
  await expect(lines.nth(3)).not.toContainText("Septembre 2026");
  // Une image, ou le dessin de la catégorie, vraiment tracé.
  await expect(lines.nth(2).locator("img")).toBeVisible();
  expect((await lines.nth(4).locator("use").boundingBox())!.width).toBeGreaterThan(20);
  await button(page, "Brouillons").click();
  await expect(lines).toHaveCount(2);
  await button(page, "En ligne").click();
  await expect(lines).toHaveCount(3);
  await page.getByRole("link", { name: /Prévision de trafic/ }).click();
  await expect(page).toHaveURL(address);
  await expect(field(page, "Titre")).toHaveValue("Prévision de trafic");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();
});

test("A-06 : un nouveau projet se crée à la première phrase, et chaque pause l'enregistre", async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  const answer = (body: Record<string, unknown>) => {
    sent.push(body);
    return { ...project, status: "DRAFT", online: false, version: sent.length, content: body.content };
  };
  await openProject(page, {}, { "POST /api/projects": answer, [`POST /api/projects/${project.id}`]: answer });
  await button(page, "Projets").click();
  await button(page, "Ajouter").click();
  await expect(page.getByRole("button", { name: "Supprimer", exact: true })).toBeHidden();
  await field(page, "Titre").pressSequentially("Un titre");
  await expect(page).toHaveURL(address);
  await saved(page);
  expect(sent.length).toBeLessThanOrEqual(2);
  await field(page, "Phrase de présentation").fill("Une phrase");
  await field(page, "Démo").fill("https://example.com");
  await expect.poll(() => (sent.at(-1)!.content as typeof project.content).demo).toBe("https://example.com");
  expect(sent.at(-1)).toMatchObject({ version: sent.length - 1, content: { title: { fr: "Un titre" }, phrase: { fr: "Une phrase" } } });
  // Le curseur n'a pas bougé pendant les enregistrements.
  await expect(field(page, "Démo")).toBeFocused();
});

test("A-04 : le texte garde ses paragraphes, ses mots surlignés et rien d'autre", async ({ page, browserName }) => {
  const server = await openProject(page, { content: { ...project.content, problem: { fr: "", en: "" } } });
  const problem = field(page, "Le problème");
  await problem.click();
  await page.keyboard.type("Une première phrase.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Une seconde, plus importante.");
  await expect(problem.locator("p")).toHaveText(["Une première phrase.", "Une seconde, plus importante."]);
  // Le dernier mot est choisi au clavier, puis surligné.
  await page.keyboard.press("ArrowLeft");
  for (let i = 0; i < "importante".length; i++) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
  await button(page, "Surligner").click();
  await expect(problem.locator("mark")).toHaveText("importante");
  await expect.poll(() => server.kept().content.problem.fr).toBe("Une première phrase.\n\nUne seconde, plus [[importante]].");
  // Un texte copié d'une page arrive sans sa mise en forme.
  await problem.locator("p").first().click();
  await page.keyboard.press("End");
  await problem.evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/html", "<b onclick='alert(1)'>gras</b>");
    clipboardData.setData("text/plain", " <b>Collée</b>");
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  // Firefox ne laisse pas un test remplir le presse-papiers d'un événement.
  if (browserName !== "firefox") {
    await expect(problem.locator("p").first()).toHaveText("Une première phrase. <b>Collée</b>");
    await expect(problem.locator("b")).toHaveCount(0);
  }
  // Le mot surligné redevient un mot simple.
  await problem.locator("mark").dblclick();
  await button(page, "Ne plus surligner").click();
  await expect(problem.locator("mark")).toHaveCount(0);
  await saved(page);
});

test("A-04 : les étapes, les chiffres et les formules se posent, se déplacent et se suppriment au clavier", async ({ page }) => {
  const server = await openProject(page);
  const titles = () => server.kept().content.steps.map(({ title }) => title.fr);
  await page.getByRole("button", { name: "Étape", exact: true }).click();
  await expect(field(page, "Titre de l’étape 3")).toBeFocused();
  await page.keyboard.type("Mesurer");
  await expect.poll(titles).toEqual(["Nettoyer", "Prévoir", "Mesurer"]);
  await button(page, "Monter l’étape 3").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Monter l’étape 2")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(titles).toEqual(["Mesurer", "Nettoyer", "Prévoir"]);
  await button(page, "Supprimer l’étape 3").focus();
  await page.keyboard.press("Enter");
  await expect.poll(titles).toEqual(["Mesurer", "Nettoyer"]);
  await expect(button(page, "Supprimer l’étape 2")).toBeFocused();
  // Une seule formule : elle vient de partir avec son étape, le bouton revient.
  await button(page, "Ajouter une formule à l’étape 1").focus();
  await page.keyboard.press("Enter");
  await expect(field(page, "Formule à côté de l’étape 1")).toBeFocused();
  await page.keyboard.type("a + b");
  await expect(button(page, "Ajouter une formule à l’étape 2")).toBeHidden();
  await expect.poll(() => server.kept().content.steps[0]!.formula).toBe("a + b");
  // Deux chiffres au plus.
  await button(page, "Chiffre mesuré").click();
  await expect(field(page, "Chiffre 2")).toBeFocused();
  await expect(button(page, "Chiffre mesuré")).toBeHidden();
  await button(page, "Supprimer le chiffre 1").click();
  await button(page, "Supprimer le chiffre 1").click();
  await expect.poll(() => server.kept().content.measures).toEqual([]);
});

test("U-11 : une image choisie arrive avec sa description, qui se change pour ce projet", async ({ page }) => {
  const server = await openProject(page);
  await button(page, "Image").click();
  await box(page).getByRole("button", { name: "ecran-assistant.png" }).click();
  await expect(box(page)).toBeHidden();
  await expect(field(page, "Description").nth(1)).toHaveValue("L’assistant répond à une question.");
  await expect.poll(() => server.kept().content.views[1]?.description.en).toBe("The assistant answers a question.");
  await button(page, "Monter l’image 2").click();
  await expect.poll(() => server.kept().content.views[0]!.description.en).toBe("The assistant answers a question.");
  await button(page, "Changer").click();
  await page.keyboard.press("Escape");
  await expect(button(page, "Changer")).toBeFocused();
});

test("R-06 : ce qui manque se lit en français sous le champ anglais, et la liste y mène", async ({ page }) => {
  await screens["projet-manques"]!(page);
  await expect(box(page).getByRole("listitem")).toHaveText(["Phrase de présentationAnglais", "Texte de l’étape 2Anglais", "La solutionAnglais"]);
  await box(page).getByRole("button", { name: "Texte de l’étape 2" }).click();
  await expect(field(page, "Texte de l’étape 2")).toBeFocused();
  const missing = page.locator(".ad-absent", { has: field(page, "Texte de l’étape 2") });
  await expect(missing).toContainText("Un modèle apprend les trajets de l’année.");
  await page.keyboard.type("A model learns.");
  await expect(missing).toHaveCount(0);
});

test("R-06 : sans description, l'image principale mène à sa fiche dans Médias", async ({ page }) => {
  await openProject(page, { missing: [{ field: "image", language: "ENGLISH" }] });
  await button(page, "Mettre à jour").click();
  await box(page).getByRole("button", { name: "Description de l’image principale" }).click();
  await expect(page).toHaveURL(`${admin}/medias`);
  await expect(page.getByRole("dialog", { name: "courbe-apprentissage.png" })).toBeVisible();
});

test("A-06 : sans réseau, le texte reste dans la page et part quand la connexion revient", async ({ page }) => {
  const server = await openProject(page);
  await page.route(`${admin}/api/projects/**`, (route) => route.abort());
  await field(page, "Titre").fill("Écrit dans le train");
  await expect(page.locator(".ad-heure")).toHaveText("Non enregistré");
  await expect(page.getByRole("alert")).toContainText("Gardez l’onglet ouvert.");
  // Ni le lien ni le bouton « Précédent » ne perdent le texte.
  await leaveOffline(page, "Projets");
  await expect(field(page, "Titre")).toHaveValue("Écrit dans le train");
  await page.unroute(`${admin}/api/projects/**`);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await saved(page);
  await expect(page.getByRole("alert")).toBeHidden();
  expect(server.kept().content.title.fr).toBe("Écrit dans le train");
});

test("A-06, SEC-04 : une session fermée laisse le texte à l'écran, et il part après la reconnexion", async ({ page }) => {
  const server = await openProject(page);
  const closed = { step: "SIGNED_OUT", closing: null, inactiveIn: null, endsIn: null };
  server.session = closed;
  await page.route(`${admin}/api/projects/**`, (route) =>
    server.session === closed ? route.fulfill({ status: 401, json: { problem: "SESSION" } }) : route.fallback(),
  );
  await field(page, "Titre").fill("Écrit trop tard");
  await expect(page.getByRole("alert")).toContainText("Reconnectez-vous dans un autre onglet");
  await expect(field(page, "Titre")).toHaveValue("Écrit trop tard");
  await expect(page).toHaveURL(address);
  server.session = signedIn;
  // Un essai part toutes les cinq secondes.
  await expect(page.locator(".ad-heure")).toHaveText("Enregistré", { timeout: 10_000 });
  expect(server.kept().content.title.fr).toBe("Écrit trop tard");
});

test("A-06 : un texte écrit juste avant de partir est enregistré", async ({ page }) => {
  const server = await openProject(page);
  await field(page, "Titre").fill("Dernier mot");
  await button(page, "Projets").click();
  await expect(page.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();
  expect(server.kept().content.title.fr).toBe("Dernier mot");
});

test("A-06 : deux appareils ne s'écrasent pas sans une question", async ({ page }) => {
  const path = `POST /api/projects/${project.id}`;
  let forced = false;
  const changedAt = new Date(2026, 11, 25, 14, 32).toISOString();
  await openProject(page, {}, {
    [path]: ({ force, content }) => {
      forced ||= force === true;
      return forced ? { ...project, version: 9, content } : new Refused({ problem: "CHANGED_ELSEWHERE", changedAt }, 409);
    },
  });
  await field(page, "Titre").fill("Mon titre");
  await expect(box(page)).toContainText("Un autre appareil l’a modifié à 14\u00a0h\u00a032.");
  await button(page, "Garder ma version").click();
  await expect(box(page)).toContainText("qui sera perdue");
  await button(page, "Revenir").click();
  await button(page, "Rouvrir le projet").click();
  await expect(field(page, "Titre")).toHaveValue("Prévision de trafic");
  await saved(page);
  expect(forced).toBe(false);
  await field(page, "Titre").fill("Mon titre");
  await button(page, "Garder ma version").click();
  await box(page).getByRole("button", { name: "Garder ma version" }).click();
  await saved(page);
  await expect(field(page, "Titre")).toHaveValue("Mon titre");
  expect(forced).toBe(true);
});

test("R-18, V-12 : les catégories se nomment dans les deux langues, et la seule d'un projet ne se supprime pas", async ({ page }) => {
  let sent: typeof categories = [];
  await screens.categories!(page);
  await page.route(`${admin}/api/categories`, async (route) => {
    sent = route.request().postDataJSON().categories;
    await route.fulfill({ json: sent });
  });
  await button(page, "Supprimer Finance").click();
  await expect(box(page).getByRole("alert")).toContainText("est la seule catégorie de\u00a0: Un titre bien plus long");
  await button(page, "Ligne").click();
  await expect(field(page, "Français, ligne 4")).toBeFocused();
  await page.keyboard.type("Données");
  await button(page, "Enregistrer").click();
  await expect(box(page).getByRole("alert")).toHaveText("Il manque l’anglais de «\u00a0Données\u00a0».");
  await expect(field(page, "English, ligne 4")).toBeFocused();
  await page.keyboard.type("Data");
  await button(page, "Changer le dessin de Données").click();
  await button(page, "Finance").click();
  await expect(button(page, "Changer le dessin de Données")).toBeFocused();
  await button(page, "Monter Données").click();
  await button(page, "Enregistrer").click();
  await expect(page.getByText("Le site est à jour.")).toBeVisible();
  expect(sent.map(({ id, name, drawing }) => [id, name.en, drawing])).toEqual([
    [categories[0]!.id, "Machine learning", "LEARNING"],
    [categories[1]!.id, "Development", "DEVELOPMENT"],
    [null, "Data", "FINANCE"],
    [categories[2]!.id, "Finance", "FINANCE"],
  ]);
});

// ---------- Avec le vrai serveur ----------

/** Une image et sa description dans les deux langues. */
async function addImage(page: Page, name: string, width: number, height: number): Promise<string> {
  const { body } = await send<{ id: string }>(page, "/api/images", name, await draw(page, { width, height, type: "image/png", corner: "#1f4fd8", rest: "#b9c8f2" }));
  await call(page, `/api/images/${body.id}/description`, { french: `Un essai, ${name}.`, english: `A trial, ${name}.` });
  return body.id;
}

test("U-10, A-06, SEC-13 : un projet s'écrit, se regarde, se publie, change, puis quitte le site", async ({ page, browser, browserName }) => {
  test.setTimeout(120_000);
  await withAccount(async () => {
    await signInForReal(page);
    const image = await addImage(page, "large.png", 1600, 1000);
    const known = (await call<typeof categories>(page, "/api/categories")).body;
    const title = `Projet de ${browserName} ${Date.now()}`;
    const content = { ...project.content, title: { fr: title, en: `${title} in English` }, categories: [known[0]!.id], image, views: [] };
    const { body: created } = await call<typeof project>(page, "/api/projects", { content, homePlace: 0 });
    const visitor = await browser.newPage({ reducedMotion: "reduce" });
    const site = new URL(admin.replace("admin.", ""));
    const visit = async (path: string) => (await visitor.goto(new URL(path, site).href))!.status();
    const online = created.addresses.french;
    const previewed = `/fr/apercu/projets/${created.id}`;

    // Un brouillon et son aperçu n'existent pas pour un visiteur.
    expect(await visit(online)).toBe(404);
    expect((await visitor.goto(admin + previewed))!.status()).toBe(404);

    await page.goto(`${admin}/projets/${created.id}`);
    await field(page, "Phrase de présentation").fill("La phrase en ligne.");
    await button(page, "Publier").click();
    await expect(box(page)).toContainText(online.split("/").at(-1)!);
    await box(page).getByRole("button", { name: "Publier" }).click();
    await expect(page.getByText("Le projet est en ligne.")).toBeVisible();
    expect(await visit(online)).toBe(200);
    await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(visitor.locator("meta[name=description]")).toHaveAttribute("content", "La phrase en ligne.");

    // L'aperçu montre la dernière phrase écrite, la page en ligne garde l'ancienne.
    await field(page, "La solution").fill("Une solution toute neuve.");
    await button(page, "Aperçu").click();
    const preview = page.frameLocator("iframe");
    await expect(preview.getByText("Une solution toute neuve.")).toBeVisible();
    await button(page, "English").last().click();
    await expect(preview.getByRole("heading", { level: 1 })).toHaveText(`${title} in English`);
    await button(page, "Téléphone").click();
    await expect.poll(() => page.locator("iframe").evaluate((frame) => (frame as HTMLIFrameElement).clientWidth)).toBe(390);
    // Un lien suivi dans l'aperçu ne fait pas quitter la page.
    await preview.getByRole("link", { name: "All my work" }).click();
    await expect(preview.getByRole("heading", { level: 1 })).toHaveText(`${title} in English`);
    await button(page, "Fermer").click();
    await visitor.reload();
    await expect(visitor.getByText("Une solution toute neuve.")).toBeHidden();

    await button(page, "Mettre à jour").click();
    await expect(page.getByText("Le site est à jour, en français et en anglais.")).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByText("Une solution toute neuve.")).toBeVisible();

    // Une fois retiré, son adresse répond « page introuvable ».
    await button(page, "Retirer du site").click();
    await box(page).getByRole("button", { name: "Retirer" }).click();
    await expect(page.getByText("Le projet n’est plus sur le site.")).toBeVisible();
    expect(await visit(online)).toBe(404);
    await button(page, "Supprimer").click();
    await box(page).getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Projet supprimé.")).toBeVisible();
    await expect(page).toHaveURL(`${admin}/projets`);
    await visitor.close();
  });
});

test("Page d'un projet : axe, le clavier, les tailles d'écran et la règle du contenu", async ({ page, browser, browserName }) => {
  test.setTimeout(120_000);
  await withAccount(async () => {
    await signInForReal(page);
    const [wide, tall] = [await addImage(page, "large.png", 1600, 1000), await addImage(page, "haute.png", 780, 1600)];
    const known = (await call<typeof categories>(page, "/api/categories")).body;
    const title = `Page de ${browserName} ${Date.now()}`;
    const view = (image: string, name: string) => ({ image, caption: { fr: `Légende ${name}`, en: `Caption ${name}` }, description: { fr: name, en: name } });
    const content = {
      ...project.content,
      title: { fr: title, en: `${title} in English` },
      categories: known.slice(0, 2).map(({ id }) => id),
      image: wide,
      demo: "https://example.com/",
      views: [view(tall, "haute"), view(wide, "large")],
    };
    const { body: created } = await call<typeof project>(page, "/api/projects", { content, homePlace: 0 });
    await call(page, `/api/projects/${created.id}/publish`, { version: created.version });

    const context = await browser.newContext({ reducedMotion: "reduce", baseURL: admin.replace("admin.", "") });
    const visitor = await context.newPage();
    const problems: string[] = [];
    visitor.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    visitor.on("pageerror", (error) => problems.push(String(error)));
    for (const path of [created.addresses.french, created.addresses.english]) {
      await visitor.goto(path);
      for (const width of [360, 768, 1160, 1440]) {
        await visitor.setViewportSize({ width, height: 830 });
        expect(await visitor.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path}, ${width}`).toBeLessThanOrEqual(0);
      }
      for (const colorScheme of modes) {
        await visitor.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        const { violations } = await new AxeBuilder({ page: visitor })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
          .analyze();
        expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.target).join(" | ")}`)).toEqual([]);
      }
    }
    // La page anglaise renvoie à la française, et l'inverse.
    await expect(visitor.locator("link[hreflang=fr]")).toHaveAttribute("href", new RegExp(`${created.addresses.french}$`));
    await expect(visitor.locator("link[hreflang=en]")).toHaveAttribute("href", new RegExp(`${created.addresses.english}$`));

    // Une image s'ouvre en grand, se parcourt et se ferme au clavier.
    await visitor.goto(created.addresses.french);
    const last = visitor.getByRole("button", { name: /large$/ }).last();
    await last.focus();
    await visitor.keyboard.press("Enter");
    const lens = visitor.getByRole("dialog");
    await expect(lens).toContainText("Légende large");
    await visitor.keyboard.press("ArrowLeft");
    await expect(lens).toContainText("Légende haute");
    await visitor.keyboard.press("Escape");
    await expect(lens).toBeHidden();
    await expect(visitor.getByRole("button", { name: /haute$/ })).toBeFocused();

    // La corde relie le problème, la méthode et la solution.
    expect(await visitor.locator("[data-rope] path").first().getAttribute("d")).toContain("C");
    expect(problems).toEqual([]);
    await context.close();
    await call(page, `/api/projects/${created.id}/delete`, {});
  });
});

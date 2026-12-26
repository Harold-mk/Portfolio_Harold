import { type Page, expect, test } from "@playwright/test";
import { Refused, admin, call, messages, openBox, openLetter, openSection, pretend, screens, signInForReal, signedIn, subjects, withAccount } from "./admin.ts";
import { fill, line, sendButton, sendForReal } from "./contact.ts";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const box = (page: Page) => page.getByRole("dialog");
const rows = (page: Page) => page.locator(".ad-liste li");
const site = admin.replace("admin.", "");

// ---------- la liste ----------

test("A-09, U-12 : la liste dit qui écrit, pourquoi et quand. Le menu compte les messages non lus", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-24T09:00:00"));
  const asked: string[] = [];
  page.on("request", (request) => request.url().includes("/api/messages?") && asked.push(new URL(request.url()).search));
  await pretend(page, signedIn);
  await openSection(page, "Messages");
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).nth(0).getByRole("link")).toHaveAccessibleName(/^Claire Vasseur\s?, non lu\s*Une alternance, Nordalia Conseil\s*Hier$/);
  await expect(rows(page).nth(1).getByRole("link")).toHaveAccessibleName(/^Idriss Benali\s?, non lu\s*Une question\s*22 déc\.$/);
  await expect(rows(page).nth(2).getByRole("link")).toHaveAccessibleName(/^Sofia Lindqvist\s*Un stage, Fjordbank\s*18 déc\.$/);
  await expect(rows(page).nth(3)).toContainText("Répondu");
  // Le début du message n'est jamais dans la liste.
  await expect(page.getByText("assistant documentaire")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Messages\s*2 non lus$/ })).toBeVisible();
  await button(page, "Archivés").click();
  await expect.poll(() => asked.at(-1)).toBe("?filter=ARCHIVED&count=50");
  await expect(button(page, "Archivés")).toHaveAttribute("aria-pressed", "true");
});

test("A-09 : cent vingt messages se montrent par cinquante, et la liste se retrouve comme on l'a laissée", async ({ page }) => {
  const many = Array.from({ length: 120 }, (_, i) => ({ ...messages[2]!, id: `0c000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `Personne ${i + 1}` }));
  await pretend(page, signedIn, { [`/api/messages/${many[60]!.id}/open`]: many[60]! });
  await page.route(`${admin}/api/messages?*`, (route) => {
    const count = Number(new URL(route.request().url()).searchParams.get("count"));
    return route.fulfill({ json: { messages: many.slice(0, count), more: count < many.length, none: false } });
  });
  await openSection(page, "Messages");
  await expect(rows(page)).toHaveCount(50);
  await button(page, "Afficher plus de messages").click();
  await expect(rows(page)).toHaveCount(100);
  await expect(page.getByRole("link", { name: /^Personne 51 / })).toBeFocused();
  await page.getByRole("link", { name: /^Personne 61 / }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Personne 61");
  await button(page, "Messages").click();
  await expect(rows(page)).toHaveCount(100);
  await button(page, "Afficher plus de messages").click();
  await expect(rows(page)).toHaveCount(120);
  await expect(button(page, "Afficher plus de messages")).toHaveCount(0);
  await button(page, "Non lus").click();
  await expect(rows(page)).toHaveCount(50);
});

test("A-09 : sans message, la rubrique le dit. Sans réseau aussi", async ({ page }) => {
  await screens["messages-premier-jour"]!(page);
  await expect(page.getByRole("group", { name: "Filtrer les messages" })).toHaveCount(0);
  await expect(page.locator(".ad-nav small")).toHaveCount(0);
  await page.route(`${admin}/api/messages?*`, (route) => route.abort());
  await page.getByRole("link", { name: "Médias" }).click();
  await page.getByRole("link", { name: "Messages" }).click();
  await expect(page.getByRole("alert")).toHaveText("Le site ne répond pas. Vérifiez votre connexion, puis réessayez.");
});

// ---------- la lettre ----------

test("V-08 : répondre ouvre la messagerie, avec l'adresse et l'objet déjà remplis", async ({ page }) => {
  await openLetter(page, { email: "claire+stage@example.com", subject: "Autre\u00a0: prix & délais ?bcc=x@example.com" });
  const href = (await page.getByRole("link", { name: "Répondre" }).getAttribute("href"))!;
  expect(href).toMatch(/^mailto:claire%2Bstage@example\.com\?subject=[^&?]+$/);
  expect(new URL(href).searchParams.get("subject")).toBe("Re\u00a0: Autre\u00a0: prix & délais ?bcc=x@example.com");
});

test("A-09, V-08 : la lettre se lit, se marque comme répondue, s'archive et se retrouve", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-24T09:00:00"));
  const server = await openLetter(page, { language: "en", body: messages[2]!.body });
  const letter = page.getByRole("article");
  await expect(letter).toContainText("claire@example.com");
  await expect(letter).toContainText("Une alternance, Nordalia Conseil");
  await expect(letter).toContainText(/23\sdécembre\s2026, \d+\sh\s42/);
  await expect(letter.locator("[lang=en]")).toHaveText(messages[2]!.body, { useInnerText: true });
  await expect(page.getByText(/^Effacé automatiquement le 23\sdécembre\s2027\.$/)).toBeVisible();
  await expect(page).toHaveTitle("Message de Claire Vasseur – Administration");
  expect(server.kept().status).toBe("READ");

  await button(page, "Marquer comme répondu").click();
  await expect(page.getByText("Marqué comme répondu.")).toBeVisible();
  await expect(letter).toContainText("répondu");
  await button(page, "Archiver").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Messages");
  await expect(page.getByText("Message archivé.")).toBeVisible();
  expect(server.kept()).toMatchObject({ archived: true, status: "ANSWERED" });
  await rows(page).getByRole("link").first().click();
  await expect(letter).toContainText("archivé");
  await button(page, "Désarchiver").click();
  await expect(letter).toContainText("répondu");
  await button(page, "Marquer comme lu").click();
  await expect(letter.locator(".ad-cachet")).toHaveCount(0);
});

test("V-08 : un message supprimé dans un autre onglet le dit", async ({ page }) => {
  const gone = new Refused({ problem: "GONE" }, 404);
  await openLetter(page, {}, { [`/api/messages/${messages[0]!.id}/answered`]: gone });
  await button(page, "Marquer comme répondu").click();
  await expect(page.getByRole("status").filter({ hasText: "Ce contenu n’existe plus." })).toBeVisible();
  await pretend(page, signedIn, { [`/api/messages/${messages[0]!.id}/open`]: gone });
  await openSection(page, "Messages");
  await rows(page).getByRole("link").first().click();
  await expect(page.getByRole("alert")).toContainText("Ce contenu n’existe plus.");
  await button(page, "Messages").click();
  await expect(rows(page)).toHaveCount(4);
});

test("V-07 : la suppression demande une confirmation, et une touche Entrée trop rapide n'efface rien", async ({ page }) => {
  const server = await openLetter(page);
  await button(page, "Supprimer").click();
  await expect(box(page)).toContainText("Cette suppression est définitive.");
  await expect(button(page, "Annuler")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeHidden();
  await expect(button(page, "Supprimer")).toBeFocused();
  expect(server.sent.filter((path) => path.endsWith("/delete"))).toHaveLength(0);
  await button(page, "Supprimer").click();
  await box(page).getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Messages");
  await expect(page.getByText("Message supprimé.")).toBeVisible();
});

test("SEC-07 : un message piégé s'affiche comme du texte, sans lien ni mise en forme, et sans dépasser", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const trap = '<img src=x onerror="window.trapped=true"><script>window.trapped=true</script> https://piege.example/ [x](javascript:alert(1)) $$x^2$$';
  await openLetter(page, { name: `${"N".repeat(70)} <b>x</b>`, company: trap, subject: trap, email: `${"a".repeat(200)}@example.com`, body: `${trap}\n${"m".repeat(900)}` });
  const letter = page.getByRole("article");
  await expect(letter).toContainText("<script>window.trapped=true</script>");
  await expect(letter.locator("a, img, script, b, .katex")).toHaveCount(0);
  expect(await page.evaluate(() => "trapped" in window)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await button(page, "Messages").click();
  await expect(rows(page)).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

// ---------- les objets du formulaire ----------

test("R-02 : les objets changent de nom et d'ordre. « Autre » reste le dernier, et leur nombre est limité", async ({ page }) => {
  let sent: typeof subjects = [];
  await openBox(page, "Objets du formulaire", {
    "POST /api/message-subjects": (body) => (sent = body.subjects as typeof subjects),
  });
  const french = () => box(page).locator("input[name=french]").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
  await expect(box(page).getByRole("button", { name: /Autre/ })).toHaveCount(0);
  await button(page, "Monter Une alternance").click();
  await button(page, "Ligne").click();
  await expect(box(page).getByLabel("Français, ligne 5")).toBeFocused();
  await page.keyboard.type("Une conférence");
  expect(await french()).toEqual(["Une alternance", "Un stage", "Un projet", "Une question", "Une conférence", "Autre"]);
  await button(page, "Enregistrer").click();
  await expect(box(page).getByRole("alert")).toHaveText("Il manque l’anglais de «\u00a0Une conférence\u00a0».");
  await expect(box(page).getByLabel("English, ligne 5")).toBeFocused();
  await page.keyboard.type("Talk");
  await button(page, "Ligne").click();
  await expect(box(page).getByLabel("Français, ligne 6")).toBeFocused();
  await page.keyboard.type("Un cours");
  await box(page).getByLabel("English, ligne 6").fill("Class");
  await button(page, "Enregistrer").click();
  await expect(box(page).getByRole("alert")).toHaveText("Gardez six objets au plus, «\u00a0Autre\u00a0» compris. Il y en a sept.");
  for (const name of ["Un cours", "Une conférence", "Une question", "Un projet", "Un stage"]) {
    await button(page, `Supprimer ${name}`).click();
  }
  await button(page, "Enregistrer").click();
  await expect(box(page).getByRole("alert")).toHaveText("Gardez trois objets au moins, «\u00a0Autre\u00a0» compris.");
  await button(page, "Ligne").click();
  await expect(box(page).getByLabel("Français, ligne 2")).toBeFocused();
  await page.keyboard.type("Un cours");
  await box(page).getByLabel("English, ligne 2").fill("Class");
  await button(page, "Enregistrer").click();
  await expect(page.getByText("Le site est à jour.")).toBeVisible();
  expect(sent.map(({ name, other }) => [name.fr, other])).toEqual([["Une alternance", false], ["Un cours", false], ["Autre", true]]);
  await expect(page.getByRole("button", { name: "Objets du formulaire" })).toContainText("3");
});

// ---------- le vrai chemin, de la page Contact à la lettre ----------

test("U-07, U-12, R-04, SEC-07 : un vrai message arrive, se lit, se suit et disparaît", async ({ page, browser, browserName }) => {
  test.setTimeout(120_000);
  await withAccount(async () => {
    await signInForReal(page);
    for (const { id } of (await call<{ messages: { id: string }[] }>(page, "/api/messages?count=100")).body.messages) {
      await call(page, `/api/messages/${id}/delete`, {});
    }
    const context = await browser.newContext({ baseURL: site });
    const visitor = await context.newPage();
    const name = `Camille <b>${browserName}</b>`;
    await visitor.goto("/fr/contact");
    await fill(visitor, { name, message: "Bonjour Harold,\n\n<script>window.trapped=true</script> https://piege.example/" });
    await sendForReal(visitor);
    await expect(visitor.getByRole("heading", { name: "Message envoyé." })).toBeVisible();
    await expect(visitor.locator("[data-sent-to]")).toHaveText("camille.martin@example.com");
    await expect(visitor.locator("[data-postmark-year]")).toHaveText(/^20\d\d$/);
    await context.close();

    await page.goto(`${admin}/messages`);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole("link", { name: /^Messages\s*1 non lu$/ })).toBeVisible();
    await rows(page).getByRole("link").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByRole("article")).toContainText("<script>window.trapped=true</script> https://piege.example/");
    await expect(page.getByRole("article").locator("a, script, b")).toHaveCount(0);
    expect(await page.evaluate(() => "trapped" in window)).toBe(false);
    // Une page rechargée rouvre la même lettre.
    await page.reload();
    await button(page, "Marquer comme répondu").click();
    await expect(page.getByRole("article")).toContainText("répondu");
    await button(page, "Messages").click();
    await expect(rows(page)).toContainText(["Répondu"]);
    await expect(page.locator(".ad-lateral .ad-nav small")).toHaveCount(0);
    await rows(page).getByRole("link").click();
    await button(page, "Supprimer").click();
    await box(page).getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Aucun message pour l’instant.")).toBeVisible();
  });
});

test("U-07 : sans JavaScript, deux erreurs puis un vrai envoi", async ({ browser, browserName }) => {
  test.setTimeout(60_000);
  // Son message ne doit pas arriver pendant que l'essai précédent compte les siens.
  await withAccount(async () => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/fr/contact");
    await expect(button(page, "Copier")).toBeHidden();
    await fill(page, { email: "camille@exemple", message: "" });
    await page.getByRole("radio", { name: "Autre" }).check();
    await line(page, "Précisez l’objet").fill("une relecture");
    await sendButton(page).click();
    await expect(page.locator(".faute:visible")).toHaveText(["L’adresse est incomplète. Exemple\u00a0: nom@domaine.fr", "Écrivez votre message."]);
    await expect(line(page, "Nom")).toHaveValue("Camille Martin");
    await expect(line(page, "Précisez l’objet")).toHaveValue("une relecture");
    await expect(line(page, "E-mail")).toBeFocused();
    // SEC-11 compte cinq envois par heure pour tous les tests : un seul navigateur envoie, les autres s'arrêtent aux erreurs.
    if (browserName === "chromium") {
      await line(page, "E-mail").fill("camille@example.com");
      await line(page, "Message").fill("Un message inventé, sans JavaScript.");
      await sendForReal(page);
      await expect(page.getByRole("heading", { name: "Message envoyé." })).toBeVisible();
      await expect(page.locator("[data-sent-to]")).toHaveText("camille@example.com");
      await page.getByRole("link", { name: "Écrire un autre message" }).click();
      await expect(line(page, "Nom")).toHaveValue("");
    }
    await context.close();
  });
});

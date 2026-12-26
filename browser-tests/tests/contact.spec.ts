import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { SENT, answerWith, button, fill, line, sendButton } from "./contact.ts";
import { modes } from "./pages.ts";

test("R-02, U-07 : chaque champ dit ce qui lui manque, et la phrase part dès que c'est corrigé", async ({ page }) => {
  const received = await answerWith(page, SENT);
  await page.goto("/fr/contact");
  const faults = page.locator(".faute:visible");
  await expect(faults).toHaveCount(0);
  await button(page, "Envoyer").click();
  await expect(faults).toHaveText(["Indiquez votre nom.", "Indiquez votre e-mail, pour que je puisse vous répondre.", "Choisissez un objet.", "Écrivez votre message."]);
  await expect(line(page, "Nom")).toBeFocused();
  await expect(line(page, "Nom")).toHaveAccessibleDescription("Indiquez votre nom.");
  await expect(page.getByRole("group", { name: "Objet" })).toHaveAccessibleDescription("Choisissez un objet.");

  await line(page, "Nom").fill("  ");
  await expect(faults).toHaveCount(4);
  await line(page, "Nom").fill("C");
  await expect(faults).toHaveCount(3);
  await expect(line(page, "Nom")).not.toHaveAttribute("aria-invalid");

  await line(page, "E-mail").fill("camille.exemple.fr");
  await expect(faults).toHaveCount(2);
  await page.getByRole("radio", { name: "Autre" }).check();
  await expect(line(page, "Précisez l’objet")).toBeVisible();
  await line(page, "Message").fill(`${"👋".repeat(4_999)}\n\n ab`);
  await expect(faults).toHaveText([/^Votre message a 5\s004 signes, pour 5\s000 au plus\.$/]);

  await button(page, "Envoyer").click();
  await expect(faults).toHaveText(["Il manque le signe @ dans l’adresse.", "Précisez l’objet en quelques mots.", /^Votre message a 5\s004 signes, pour 5\s000 au plus\.$/]);
  await expect(line(page, "E-mail")).toBeFocused();
  await line(page, "Message").press("Control+End");
  await line(page, "Message").press("Backspace");
  await expect(faults.last()).toHaveText(/^Votre message a 5\s003 signes/);
  // Le signe @ est là : la phrase part. Une autre n'apparaît pas pendant la saisie.
  await line(page, "E-mail").fill("camille@exemple");
  await expect(faults).toHaveCount(2);
  await page.getByRole("radio", { name: "Un projet" }).check();
  await expect(line(page, "Précisez l’objet")).toBeHidden();
  await expect(faults).toHaveCount(1);
  await line(page, "Message").fill("👋".repeat(5_000));
  await expect(faults).toHaveCount(0);
  await button(page, "Envoyer").click();
  await expect(faults).toHaveText(["L’adresse est incomplète. Exemple\u00a0: nom@domaine.fr"]);
  expect(received).toHaveLength(0);

  await line(page, "E-mail").fill("camille+stage@mon-site.exemple.fr");
  await button(page, "Envoyer").click();
  await expect(page.getByRole("heading", { name: "Message envoyé." })).toBeVisible();
  expect(received).toHaveLength(1);
  expect(received[0]!.get("email")).toBe("camille+stage@mon-site.exemple.fr");
  expect(received[0]!.get("site")).toBe("");
});

test("U-07 : une erreur vue par le serveur seul se montre aussi sous son champ", async ({ page }) => {
  await answerWith(page, { sent: false, faults: { subject: "Choisissez un objet.", message: "Écrivez votre message." } });
  await page.goto("/fr/contact");
  await fill(page);
  await button(page, "Envoyer").click();
  await expect(page.locator(".faute:visible")).toHaveText(["Choisissez un objet.", "Écrivez votre message."]);
  await expect(page.getByRole("radio", { name: "Un projet" })).toBeFocused();
});

test("V-14 : un envoi impossible dit pourquoi, et le texte reste pour réessayer", async ({ page }) => {
  const tooFast = "Votre message n’est pas parti\u00a0: l’envoi était trop rapide. Attendez quelques secondes, puis réessayez.";
  const received = await answerWith(page, "LOST", { sent: false, refusal: tooFast, mark: "une-marque-neuve" }, SENT);
  await page.goto("/fr/contact");
  await fill(page);
  await button(page, "Envoyer").click();
  await expect(page.getByRole("alert")).toHaveText("Votre message n’est pas parti. Votre texte est conservé\u00a0: réessayez dans un instant, ou écrivez-moi à bonjour@example.com.");
  await expect(line(page, "Message")).toHaveValue(/Seriez-vous disponible/);
  await expect(line(page, "Nom")).toHaveValue("Camille Martin");
  await button(page, "Envoyer").click();
  await expect(page.getByRole("alert")).toHaveText(tooFast);
  // La réponse s'est perdue, peut-être après l'enregistrement : le même formulaire repart, à l'identique. Le serveur le reconnaît.
  expect(received[1]!.toString()).toBe(received[0]!.toString());
  await button(page, "Envoyer").click();
  await expect(page.getByRole("heading", { name: "Message envoyé." })).toBeVisible();
  expect(received[2]!.get("mark")).toBe("une-marque-neuve");
});

test("U-07 : un double clic n'envoie qu'une fois, et le bouton dit que l'envoi est en cours", async ({ page }) => {
  let sendings = 0;
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/contact", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    sendings++;
    await waiting;
    await route.fulfill({ json: SENT });
  });
  await page.goto("/fr/contact");
  await fill(page);
  await button(page, "Envoyer").dblclick();
  await expect(sendButton(page)).toHaveText("Envoi en cours");
  await sendButton(page).click({ force: true });
  await line(page, "Nom").press("Enter");
  answer();
  await expect(page.getByRole("heading", { name: "Message envoyé." })).toBeVisible();
  expect(sendings).toBe(1);
});

test("U-07, Q-06 : tout se fait au clavier, et la confirmation est lue", async ({ page, browserName }) => {
  const received = await answerWith(page, SENT);
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.goto("/fr/contact");
  await line(page, "Nom").focus();
  await page.keyboard.type("Camille Martin");
  await page.keyboard.press(tab);
  await expect(line(page, "E-mail")).toBeFocused();
  await page.keyboard.type("camille@example.com");
  await page.keyboard.press(tab);
  await expect(line(page, "Entreprise (facultatif)")).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.getByRole("radio", { name: "Un stage" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Une alternance" })).toBeChecked();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("ArrowRight");
  }
  await expect(page.getByRole("radio", { name: "Autre" })).toBeFocused();
  await page.keyboard.press(tab);
  await expect(line(page, "Précisez l’objet")).toBeFocused();
  await page.keyboard.type("une relecture");
  await page.keyboard.press(tab);
  await expect(line(page, "Message")).toBeFocused();
  await page.keyboard.type("Bonjour,");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Deux lignes.");
  // Le champ piège n'est jamais sur le chemin.
  await page.keyboard.press(tab);
  await expect(button(page, "Envoyer")).toBeFocused();
  await page.keyboard.press("Enter");

  const sent = page.getByRole("group", { name: "Message envoyé." });
  await expect(sent).toBeFocused();
  await expect(sent).toHaveAccessibleDescription("Merci. Je vous répondrai à l’adresse camille@example.com.");
  await expect(page.locator("[data-form]")).toBeHidden();
  expect(received[0]!.get("other")).toBe("une relecture");
  expect(received[0]!.get("message")).toMatch(/^Bonjour,\r?\nDeux lignes\.$/);
  await expect(page.locator("[data-postmark-day]")).toHaveText("25 déc");
  await expect(page.locator("[data-postmark-year]")).toHaveText("2026");
  await expect(sent.getByRole("link", { name: "Voir mes réalisations" })).toHaveAttribute("href", "/fr/realisations");

  await sent.getByRole("link", { name: "Écrire un autre message" }).press("Enter");
  await expect(line(page, "Nom")).toHaveValue("Camille Martin");
  await expect(line(page, "E-mail")).toHaveValue("camille@example.com");
  await expect(line(page, "Message")).toHaveValue("");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Un stage" })).toBeFocused();
});

test("U-07 : la feuille s'allonge avec le texte, sans barre de défilement", async ({ page }) => {
  await page.goto("/fr/contact");
  const message = line(page, "Message");
  const height = async () => (await message.boundingBox())!.height;
  const empty = await height();
  await message.fill(Array.from({ length: 30 }, (_, i) => `Ligne ${i + 1}`).join("\n"));
  await expect.poll(height).toBeGreaterThan(empty * 4);
  expect(await message.evaluate((sheet) => sheet.scrollHeight - sheet.clientHeight)).toBeLessThanOrEqual(1);
});

test("Fiche 7 : l'adresse se copie, même si le navigateur refuse", async ({ browser, browserName }) => {
  const context = await browser.newContext(browserName === "chromium" ? { permissions: ["clipboard-read", "clipboard-write"] } : {});
  const page = await context.newPage();
  await page.goto("/fr/contact");
  await button(page, "Copier").click();
  await expect(button(page, "Adresse copiée")).toBeVisible();
  if (browserName === "chromium") {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("bonjour@example.com");
  }
  await expect(button(page, "Copier")).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("refus")) } }));
  await button(page, "Copier").click();
  await expect(button(page, "Adresse sélectionnée")).toBeVisible();
  expect(await page.evaluate(() => getSelection()!.toString())).toBe("bonjour@example.com");
  await context.close();
});

test("Demande de Harold : chaque lien a son icône, LinkedIn et GitHub gardent leur logo, noir en clair et blanc en sombre", async ({ page }) => {
  await page.goto("/fr/contact");
  const others = page.getByRole("complementary", { name: "Me joindre autrement" });
  for (const [name, href] of [["bonjour@example.com", "mailto:bonjour@example.com"], ["LinkedIn", "https://www.linkedin.com/in/exemple"], ["GitHub", "https://github.com/exemple"]] as const) {
    // Un lecteur d'écran lit le nom du lien, et rien de l'icône.
    await expect(others.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
    await expect(others.getByRole("link", { name, exact: true }).locator(".joindre-icone")).toBeVisible();
  }
  const shown = () => others.locator("img:visible").evaluateAll((images) => images.map((image) => /(\w+)-(black|white)/.exec((image as HTMLImageElement).src)![0]));
  for (const mode of modes) {
    await page.emulateMedia({ colorScheme: mode });
    expect(await shown()).toEqual(mode === "light" ? ["linkedin-black", "github-black"] : ["linkedin-white", "github-white"]);
  }
  // Le choix du visiteur l'emporte sur celui de son appareil.
  await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
  expect(await shown()).toEqual(["linkedin-black", "github-black"]);
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  expect(await shown()).toEqual(["linkedin-white", "github-white"]);
});

test("Q-06 : axe ne signale rien sur les erreurs, le refus et la confirmation", async ({ page }) => {
  // Six analyses : un ordinateur lent en a besoin.
  test.setTimeout(90_000);
  await answerWith(page, "LOST", SENT);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr/contact");
  const check = async (state: string) => {
    for (const colorScheme of modes) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
      expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.target).join(" | ")}`), `${state}, ${colorScheme}`).toEqual([]);
    }
  };
  await page.getByRole("radio", { name: "Autre" }).check();
  await button(page, "Envoyer").click();
  await expect(page.locator(".faute:visible")).toHaveCount(4);
  await check("erreurs");
  await fill(page);
  await button(page, "Envoyer").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await check("refus");
  await button(page, "Envoyer").click();
  await expect(page.getByRole("heading", { name: "Message envoyé." })).toBeVisible();
  // Sans mouvement : l'enveloppe est déjà à sa place.
  expect(await page.locator("[data-envelope]").evaluate((envelope) => envelope.getAnimations({ subtree: true }).length)).toBe(0);
  await check("confirmation");
});

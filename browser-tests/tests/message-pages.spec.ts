import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { admin } from "./admin.ts";
import { fill, line, sendButton } from "./contact.ts";
import { modes } from "./pages.ts";

// Caddy devant le site d'essai, puis le même Caddy devant un site arrêté.
const door = "http://localhost:8090";
const alone = "http://localhost:8091";

const messages = [
  { name: "introuvable", address: "/fr/inconnue", status: 404, title: "Cette page n’existe pas.", action: "Retour à l’accueil" },
  { name: "introuvable-en", address: "/en/unknown", status: 404, title: "This page doesn’t exist.", action: "Back to home" },
  { name: "indisponible", address: `${alone}/fr/contact`, status: 503, title: "Je reviens vite.", action: "Réessayer" },
  { name: "indisponible-en", address: `${alone}/en`, status: 503, title: "Back soon.", action: "Try again" },
  { name: "admin-introuvable", address: `${admin}/inconnue`, status: 404, title: "Cette page n’existe pas.", action: "Retour à l’accueil" },
];

for (const { name, address, status, title, action } of messages) {
  test(`SEC-13, Q-06 : ${name}, une phrase, une action, et axe ne signale rien`, async ({ page }) => {
    const refused: string[] = [];
    page.on("console", (message) => message.type() === "error" && refused.push(message.text()));
    const answer = await page.goto(address);
    expect(answer!.status()).toBe(status);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("link", { name: action })).toBeVisible();
    // Le fil est dessiné : le script est arrivé, et ses styles aussi.
    await expect(page.locator(".page-message .fil path").first()).toHaveAttribute("d", /^M/);
    await expect(page.locator(".page-message")).toHaveCSS("position", "relative");
    expect(refused.filter((text) => !text.includes(`status of ${status}`)), "Le navigateur ne refuse rien").toEqual([]);
    for (const colorScheme of modes) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
      expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.target).join(" | ")}`)).toEqual([]);
    }
  });
}

test("Q-03 : une page de message tient dans l'écran, de 320 à 1 440 pixels", async ({ page }) => {
  for (const { address } of messages) {
    await page.goto(address);
    for (const width of [320, 360, 390, 768, 1159, 1160, 1440]) {
      await page.setViewportSize({ width, height: 830 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${address}, ${width}`).toBeLessThanOrEqual(width);
    }
  }
});

test("Q-06 : la page introuvable s'utilise au clavier", async ({ page, browserName }) => {
  await page.goto("/fr/inconnue");
  const next = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.locator(".page-message .bouton").focus();
  await page.keyboard.press(next);
  await expect(page.getByRole("link", { name: "Voir mes réalisations" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/fr\/realisations$/);
});

test("Fiche 8 : le site arrêté montre « Je reviens vite. » à toutes ses adresses, dans la bonne langue", async ({ request }) => {
  for (const [path, language, title] of [
    ["/fr/realisations", "en", "Je reviens vite."],
    ["/en/work", "fr", "Back soon."],
    ["/", "fr-FR,fr;q=0.9", "Je reviens vite."],
    ["/", "de", "Back soon."],
    ["/france", "de", "Back soon."],
    ["/assets/css/absent.css", "fr", "Je reviens vite."],
  ] as const) {
    const answer = await request.get(`${alone}${path}`, { headers: { "Accept-Language": language } });
    expect(answer.status(), path).toBe(503);
    expect(await answer.text(), path).toContain(title);
  }
  const answer = await request.get(`${alone}/fr`);
  const site = await request.get(`${door}/fr`);
  expect(site.status()).toBe(200);
  // SEC-10 : Caddy donne exactement les protections du site.
  for (const header of ["content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy"]) {
    expect(answer.headers()[header], header).toBe(site.headers()[header]);
  }
  expect(answer.headers()["cache-control"]).toBe("no-store");
  for (const { headers } of [{ headers: answer.headers() }, { headers: site.headers() }]) {
    expect(headers["server"]).toBeUndefined();
    expect(headers["via"]).toBeUndefined();
  }
});

test("V-14 : le site s'arrête pendant l'écriture d'un message, le texte reste et le refus se voit", async ({ page }) => {
  await page.goto("/fr/contact");
  await fill(page, { message: "Un texte à ne pas perdre." });
  const stopped = await (await page.request.get(`${alone}/fr/contact`)).text();
  await page.route("**/fr/contact", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 503, contentType: "text/html; charset=utf-8", body: stopped }) : route.continue()));
  await sendButton(page).click();
  await expect(page.getByText("Votre message n’est pas parti.")).toBeVisible();
  await expect(line(page, "Message")).toHaveValue("Un texte à ne pas perdre.");
});

test("A-01 : derrière Caddy, l'administration garde sa propre adresse", async ({ page, request }) => {
  await page.goto(`${admin.replace("8080", "8090")}/connexion`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect((await request.get(`${door}/connexion`)).status()).toBe(404);
});

import { expect, test } from "@playwright/test";

test("En-tête : les cinq pages dans l'ordre, et la page en cours est signalée", async ({ page }) => {
  await page.goto("/fr/blog");
  const menu = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(menu.getByRole("link")).toHaveText(["Accueil", "À propos", "Réalisations", "Blog", "Contact"]);
  await expect(menu.locator("[aria-current=page]")).toHaveText("Blog");
});

test("Pied de page : l'invitation disparaît sur la page Contact", async ({ page }) => {
  await page.goto("/fr");
  await expect(page.locator("footer").getByRole("link", { name: "Me contacter" })).toBeVisible();
  await page.goto("/fr/contact");
  await expect(page.locator("footer").getByRole("link", { name: "Me contacter" })).toHaveCount(0);
  await expect(page.locator("footer h2")).toHaveCount(0);
});

test("Pied de page : il est court sans invitation, et le lien de la page ouverte est souligné", async ({ page }) => {
  const space = () => page.locator("footer").evaluate((footer) => parseFloat(getComputedStyle(footer).paddingTop));
  await page.goto("/fr");
  const tall = await space();
  for (const path of ["/fr/contact", "/en/contact", "/fr/mentions-legales", "/en/privacy-policy"]) {
    await page.goto(path);
    expect(await space(), path).toBeLessThan(tall / 2);
  }
  await expect(page.locator(".pied-liens a[aria-current=page]")).toHaveText("Privacy policy");
  await expect(page.locator(".pied-liens a[aria-current=page]")).toHaveCSS("text-decoration-line", "underline");
  await expect(page.locator(".pied-liens a:not([aria-current])").first()).toHaveCSS("text-decoration-line", "none");
});

test("Clavier : « Aller au contenu » vient en premier et y mène", async ({ page }) => {
  await page.goto("/fr");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test.describe("menu du téléphone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("il s'ouvre, se ferme avec Échap et rend le focus au bouton", async ({ page }) => {
    await page.goto("/fr");
    const menu = page.getByRole("navigation", { name: "Navigation principale" });
    await expect(menu).toBeHidden();

    await page.getByRole("button", { name: "Menu" }).click();
    await expect(menu).toBeVisible();
    const close = page.getByRole("button", { name: "Fermer" });
    await expect(close).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
  });

  test("il se ferme quand on touche ailleurs, et mène à une page", async ({ page }) => {
    await page.goto("/fr");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.mouse.click(200, 700);
    await expect(page.getByRole("navigation")).toBeHidden();

    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("navigation").getByRole("link", { name: "Réalisations" }).click();
    await page.waitForURL("**/fr/realisations");
  });
});

test("Sans JavaScript, les pages restent accessibles sur téléphone", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto("/fr");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Contact" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
  await context.close();
});

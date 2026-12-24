import { expect, test, type Page } from "@playwright/test";

const LIGHT = "rgb(252, 252, 252)";
const DARK = "rgb(16, 16, 18)";
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const toggle = (page: Page) => page.getByRole("button", { name: "Changer de mode, clair ou sombre" }).click();

for (const [colorScheme, first, second] of [
  ["light", LIGHT, DARK],
  ["dark", DARK, LIGHT],
] as const) {
  test.describe(`appareil en mode ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("Q-06 : le site suit l'appareil", async ({ page }) => {
      await page.goto("/fr");
      expect(await background(page)).toBe(first);
    });

    test("U-02 : le bouton change de mode, et le choix est gardé sans cookie", async ({ page, context }) => {
      await page.goto("/fr");
      await toggle(page);
      expect(await background(page)).toBe(second);

      await page.goto("/fr/blog");
      expect(await background(page)).toBe(second);
      expect(await context.cookies()).toEqual([]);

      await toggle(page);
      expect(await background(page)).toBe(first);
    });
  });
}

test("Q-06 : le site suit l'appareil même sans JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto("/fr");
  const styled = await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);
  expect(styled).toBe(DARK);
  await context.close();
});

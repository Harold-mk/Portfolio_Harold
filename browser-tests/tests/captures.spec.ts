import { expect, test } from "@playwright/test";
import { screens } from "./admin.ts";
import { languages, modes, pages } from "./pages.ts";

// Chaque écran est comparé à sa dernière version validée. Après un changement voulu :
// docker compose run --rm browser-tests --update-snapshots=changed captures
const widths = [360, 768, 1440];

for (const { name, ...paths } of pages.filter((page) => ["accueil", "contact", "composants"].includes(page.name))) {
  for (const language of languages) {
    for (const colorScheme of modes) {
      for (const width of widths) {
        test(`Q-03, Q-06 : ${name}, ${language}, ${colorScheme}, ${width} pixels`, async ({ browser }) => {
          const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", viewport: { width, height: 830 } });
          const page = await context.newPage();
          await page.goto(paths[language]);
          await page.evaluate(() => document.fonts.ready);
          await expect(page).toHaveScreenshot(`${name}-${language}-${colorScheme}-${width}.png`, { fullPage: true });
          await context.close();
        });
      }
    }
  }
}

test("Menu du téléphone ouvert", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto("/fr/realisations");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("menu-telephone.png");
  await context.close();
});

// L'administration : les écrans qui réunissent tous ses composants.
const adminScreens = ["connexion-fausse", "code", "lien-telephone", "lien-codes", "reglages", "confirmer", "toujours-la"];

for (const name of adminScreens) {
  for (const colorScheme of modes) {
    for (const width of [360, 1440]) {
      test(`Q-03, Q-06 : administration, ${name}, ${colorScheme}, ${width} pixels`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", viewport: { width, height: 830 } });
        const page = await context.newPage();
        await screens[name]!(page);
        // Un bouton survolé change de couleur : la souris attend dans un coin.
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`admin-${name}-${colorScheme}-${width}.png`, { fullPage: true });
        await context.close();
      });
    }
  }
}

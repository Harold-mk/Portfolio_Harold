import { expect, test } from "@playwright/test";
import { screens } from "./admin.ts";
import { keyboardSizes, lostByKeyboard } from "./pages.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

// Le menu « + » se ferme avec Tab : un test d'A-04 s'en sert au clavier. La barre n'existe que pour des mots choisis : son test est dans « keyboard.spec.ts ».
const { "article-menu": _, "article-barre": __, ...walked } = screens;

for (const [name, open] of Object.entries(walked)) {
  test(`Q-04 : administration, ${name}, la touche Tab atteint tout, et le curseur se voit toujours`, async ({ page }) => {
    // Un article ouvert en entier a près de soixante-dix arrêts, parcourus dans deux tailles.
    test.slow();
    await open(page);
    // Un écran se dessine après la réponse du serveur, puis place lui-même son curseur.
    await expect(page.locator("a, button").first()).toBeVisible();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50))));
    for (const viewport of keyboardSizes) {
      await page.setViewportSize(viewport);
      expect.soft(await lostByKeyboard(page), `${viewport.width} pixels`).toEqual([]);
    }
  });
}

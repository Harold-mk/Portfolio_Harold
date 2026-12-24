import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { languages, modes, pages } from "./pages.ts";

const screens = { ordinateur: { width: 1440, height: 830 }, téléphone: { width: 390, height: 844 } };

for (const colorScheme of modes) {
  for (const [screen, viewport] of Object.entries(screens)) {
    test.describe(`mode ${colorScheme}, ${screen}`, () => {
      test.use({ colorScheme, viewport, contextOptions: { reducedMotion: "reduce" } });

      for (const { name, ...paths } of pages) {
        for (const language of languages) {
          test(`Q-06 : ${name} en ${language}, axe ne signale rien`, async ({ page }) => {
            await page.goto(paths[language]);
            if (screen === "téléphone") {
              await page.locator("[data-toggle-menu]").click();
            }
            const { violations } = await new AxeBuilder({ page })
              .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
              .analyze();
            expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.target).join(" | ")}`)).toEqual([]);
          });
        }
      }
    });
  }
}

import { expect, test } from "@playwright/test";
import { screens } from "./admin.ts";
import { languages, pages, tooSmallWhenZoomed, tooWideWhenSpaced } from "./pages.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

// Les pages remplies de projets et d'articles se vérifient dans leurs propres parcours.
for (const { name, ...paths } of pages) {
  test(`Q-04 : ${name}, un texte à lire est deux fois plus grand à 200 %`, async ({ page }) => {
    for (const language of languages) {
      await page.goto(paths[language]);
      expect(await tooSmallWhenZoomed(page), paths[language]).toEqual([]);
    }
  });

  test(`Q-04 : ${name}, rien ne dépasse quand un visiteur espace les lettres`, async ({ page }) => {
    for (const language of languages) {
      await page.goto(paths[language]);
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 390, 768, 1160, 1440]) {
        await page.setViewportSize({ width, height: 830 });
        expect(await tooWideWhenSpaced(page), `${paths[language]}, ${width} pixels`).toEqual([]);
      }
    }
  });
}

for (const [name, open] of Object.entries(screens)) {
  test(`Q-04 : administration, ${name}, un texte à lire double à 200 %, et rien ne dépasse avec des lettres espacées`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 830 });
    await open(page);
    for (const width of [390, 320, 768, 1160, 1440]) {
      await page.setViewportSize({ width, height: 830 });
      expect.soft(await tooWideWhenSpaced(page), `${width} pixels`).toEqual([]);
    }
    expect(await tooSmallWhenZoomed(page)).toEqual([]);
  });
}

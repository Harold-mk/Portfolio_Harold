import { expect, test } from "@playwright/test";
import { languages, pages } from "./pages.ts";

const widths = [360, 390, 768, 1159, 1160, 1440];

for (const { name, ...paths } of pages) {
  for (const language of languages) {
    test(`Q-03 : ${name} en ${language} ne défile jamais en largeur`, async ({ page }) => {
      await page.goto(paths[language]);
      await page.evaluate(() => document.fonts.ready);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 830 });
        // Mesure le contenu lui-même : la page masque ce qui dépasse, il ne faut pas s'y fier.
        const tooWide = await page.evaluate(() => {
          const limit = document.documentElement.clientWidth;
          return [...document.querySelectorAll("main *, .haut *, .pied-fin *, .pied-liens *")]
            .filter((element) => !element.closest("svg") && element.checkVisibility())
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return box.right > limit + 0.5 || box.left < -0.5;
            })
            .map((element) => `${element.tagName}.${element.className} ${element.textContent?.trim().slice(0, 30)}`);
        });
        expect(tooWide, `à ${width} pixels`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `à ${width} pixels`).toBeLessThanOrEqual(width);
      }
    });
  }
}

test("Q-03 : tout ce qui se touche mesure au moins 44 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/fr/composants");
  await page.getByRole("button", { name: "Menu" }).click();
  const tooSmall = await page.evaluate(() =>
    [...document.querySelectorAll("a, button, input")]
      .filter((element) => !element.classList.contains("saut") && element.checkVisibility())
      .map((element) => ({ element, height: element.getBoundingClientRect().height }))
      .filter(({ height }) => height < 44)
      .map(({ element, height }) => `${element.textContent?.trim()} : ${height}`),
  );
  expect(tooSmall).toEqual([]);
});

test("Polices : elles viennent du site, aucune requête ne part ailleurs", async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(baseURL!)) elsewhere.push(request.url());
  });
  await page.goto("/fr/composants");
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family.replaceAll('"', "")),
  );
  expect(new Set(loaded)).toEqual(new Set(["Schibsted Grotesk", "Mynerve", "Handlee"]));
  expect(elsewhere).toEqual([]);
});

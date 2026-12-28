import { expect, test } from "@playwright/test";
import { admin } from "./admin.ts";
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

test("Q-03 : l'échelle suit la taille de l'écran", async ({ page }) => {
  await page.goto("/fr");
  // Au-delà de l'écran de référence, la page ne grandit plus : elle annulerait sinon le zoom du visiteur (Q-04).
  const wide = (width: number, height: number) => Math.min(1, Math.max(0.79, Math.min(width / 1440, Math.max(height, 660) / 830)));
  const narrow = (width: number) => Math.min(width / 390, 1.75);
  const cases = [
    { width: 320, height: 568, scale: narrow(320) },
    { width: 393, height: 695, scale: narrow(393) },
    { width: 768, height: 1024, scale: narrow(768) },
    { width: 1160, height: 830, scale: wide(1160, 830) },
    { width: 1440, height: 600, scale: wide(1440, 600) },
    { width: 1440, height: 830, scale: wide(1440, 830) },
    { width: 1920, height: 1080, scale: wide(1920, 1080) },
    { width: 2560, height: 1440, scale: wide(2560, 1440) },
  ];
  for (const { width, height, scale } of cases) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const ruler = document.createElement("div");
          ruler.style.width = "calc(1000px * var(--s))";
          document.body.append(ruler);
          const measured = ruler.getBoundingClientRect().width / 1000;
          ruler.remove();
          return measured;
        }), `à ${width} sur ${height} pixels`)
      .toBeCloseTo(scale, 2);
  }
});

// Le moteur de Safari utilisé ici est plus récent que celui des iPhone : il ne montre pas ce défaut, qui agrandissait tout le site.
for (const address of ["/fr", admin]) {
  test(`Q-03 : aucun angle n'est calculé d'un seul tenant, ${address}`, async ({ page }) => {
    await page.goto(address);
    const styles = await page.evaluate(() =>
      Promise.all([...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")].map(async ({ href }) => (await fetch(href)).text())),
    );
    const rules = styles.join("\n").replaceAll(/\/\*.*?\*\//gs, "");
    expect(rules).toContain("atan2(");
    expect(rules).not.toMatch(/\btan\(\s*atan2\(/);
  });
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

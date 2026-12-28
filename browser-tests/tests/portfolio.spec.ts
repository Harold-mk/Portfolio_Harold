import { AxeBuilder } from "@axe-core/playwright";
import { type Browser, type BrowserContextOptions, type Page, expect, test } from "@playwright/test";
import { admin, signInForReal, withAccount } from "./admin.ts";
import { languages, modes, pages, tooSmallWhenZoomed, tooWideWhenSpaced } from "./pages.ts";
import { addOlderProjects, emptySite, fillSite, works } from "./portfolio.ts";

const portfolio = pages.filter(({ name }) => ["accueil", "a-propos", "realisations"].includes(name));
const wide = { width: 1440, height: 830 };
const phone = { width: 390, height: 844 };
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Un visiteur, sur le vrai site. Aucune erreur ne doit apparaître dans sa console. */
async function visit(browser: Browser, options: BrowserContextOptions, look: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: wide, baseURL: admin.replace("admin.", ""), ...options });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(String(error)));
  await look(page);
  expect(problems).toEqual([]);
  await context.close();
}

/** Les projets affichés, dans l'ordre. */
const shown = (page: Page) => page.locator("[data-cards] h3:visible");
const titles = (kind?: number) => works.filter(({ kinds }) => kind === undefined || (kinds as readonly number[]).includes(kind)).map(({ title }) => title);

test("Pages du portfolio remplies : axe, tailles, filtres, compétences, clavier, et sans JavaScript", async ({ page, browser, browserName }) => {
  test.setTimeout(300_000);
  await withAccount(async () => {
    await signInForReal(page);
    const [project] = await fillSite(page);

    await test.step("Q-06 : axe ne signale rien", () =>
      Promise.all(
        [wide, phone].map((viewport) =>
          visit(browser, { viewport }, async (visitor) => {
            for (const paths of portfolio) {
              for (const language of languages) {
                await visitor.goto(paths[language]);
                for (const colorScheme of modes) {
                  await visitor.emulateMedia({ colorScheme, reducedMotion: "reduce" });
                  const { violations } = await new AxeBuilder({ page: visitor })
                    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
                    .analyze();
                  expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.target).join(" | ")}`), paths[language]).toEqual([]);
                }
              }
            }
          }),
        ),
      ));

    await test.step("Q-03 : rien ne dépasse, et tout se touche facilement", () =>
      visit(browser, {}, async (visitor) => {
        for (const paths of portfolio) {
          for (const language of languages) {
            await visitor.goto(paths[language]);
            await visitor.evaluate(() => document.fonts.ready);
            for (const width of [360, 600, 768, 1159, 1160, 1440]) {
              await visitor.setViewportSize({ width, height: 830 });
              const found = await visitor.evaluate(() => {
                const name = (element: Element) => `${element.tagName}.${element.className} ${element.textContent?.trim().slice(0, 30)}`;
                const visible = [...document.querySelectorAll("main *")].filter((element) => !element.closest("svg, .lu") && element.checkVisibility());
                return {
                  scroll: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
                  tooWide: visible.filter((element) => {
                    const { left, right } = element.getBoundingClientRect();
                    return right > document.documentElement.clientWidth + 0.5 || left < -0.5;
                  }).map(name),
                  tooSmall: visible.filter((element) => element.matches("a, button") && element.getBoundingClientRect().height < 44).map(name),
                };
              });
              expect(found, `${paths[language]}, ${width} pixels`).toEqual({ scroll: 0, tooWide: [], tooSmall: [] });
            }
          }
        }
      }));

    await test.step("Q-04 : un texte à lire double à 200 %, et rien ne dépasse avec des lettres espacées", () =>
      visit(browser, {}, async (visitor) => {
        // Les tailles ne dépendent pas du navigateur : un seul suffit, comme dans zoom.spec.ts.
        for (const path of browserName === "chromium" ? [...portfolio.flatMap(({ fr, en }) => [fr, en]), project!.french, project!.english] : []) {
          await visitor.goto(path);
          await visitor.evaluate(() => document.fonts.ready);
          for (const width of [320, 390, 768, 1160, 1440]) {
            await visitor.setViewportSize({ width, height: 830 });
            expect.soft(await tooWideWhenSpaced(visitor), `${path}, ${width} pixels`).toEqual([]);
          }
          if (path.startsWith("/fr")) {
            expect(await tooSmallWhenZoomed(visitor), path).toEqual([]);
          }
        }
      }));

    await test.step("P-04, U-04 : les projets se filtrent et s'affichent par rangées entières", () =>
      visit(browser, {}, async (visitor) => {
        await visitor.goto("/fr/realisations");
        const status = visitor.locator("[data-work-status]");
        await expect(shown(visitor)).toHaveText(titles().slice(0, 9));
        await expect(visitor.locator("[data-filters] button")).toHaveText(["Tous les projets", "Machine Learning", "Intelligence artificielle", "Développement", "Finance"]);

        // Au clavier : le reste arrive, et le premier nouveau projet prend le curseur.
        await button(visitor, "Afficher plus de projets").focus();
        await visitor.keyboard.press("Enter");
        await expect(shown(visitor)).toHaveText(titles());
        await expect(visitor.getByRole("link", { name: new RegExp(titles()[9]!) })).toBeFocused();
        await expect(status).toHaveText("De nouveaux projets sont affichés.");
        await expect(button(visitor, "Afficher plus de projets")).toBeHidden();

        const note = visitor.locator("[data-formula-note]");
        const usual = await note.textContent();
        await button(visitor, "Finance").focus();
        await visitor.keyboard.press("Space");
        await expect(shown(visitor)).toHaveText(titles(3));
        await expect(button(visitor, "Finance")).toHaveAttribute("aria-pressed", "true");
        await expect(button(visitor, "Tous les projets")).toHaveAttribute("aria-pressed", "false");
        await expect(status).toHaveText("Projets affichés\u00a0: Finance.");
        await expect(note).not.toHaveText(usual!);
        await button(visitor, "Tous les projets").click();
        await expect(shown(visitor)).toHaveText(titles().slice(0, 9));
        await expect(note).toHaveText(usual!);

        // Une fenêtre plus étroite garde sa dernière rangée pleine.
        await visitor.setViewportSize({ width: 768, height: 1024 });
        await expect(shown(visitor)).toHaveCount(10);
        await visitor.setViewportSize(phone);
        await visitor.reload();
        await expect(shown(visitor)).toHaveCount(5);
      }));

    await test.step("P-07, P-08, U-03, U-05 : une compétence mène à ses projets, puis à la page d'un projet", () =>
      visit(browser, {}, async (visitor) => {
        await visitor.goto("/fr/a-propos");
        const lit = visitor.locator("[data-project]:visible:not(.preuve--eteinte) b");
        const threads = visitor.locator("[data-skills] > .fil path");
        await expect(button(visitor, "Python")).toHaveAttribute("aria-pressed", "true");
        await expect(lit).toHaveText([titles()[0]!, titles()[5]!, titles()[7]!]);
        await expect(threads).toHaveCount(3);

        await button(visitor, "SQL").focus();
        await visitor.keyboard.press("Enter");
        await expect(lit).toHaveText([titles()[5]!]);
        await expect(threads).toHaveCount(1);
        await expect(visitor.locator("[data-skills-status]")).toHaveText(`SQL\u00a0: ${titles()[5]}`);

        // Un seul domaine est ouvert, et sa première compétence est choisie.
        await button(visitor, "Vision et langage").focus();
        await visitor.keyboard.press("Enter");
        await expect(button(visitor, "Vision et langage")).toHaveAttribute("aria-expanded", "true");
        await expect(button(visitor, "SQL")).toBeHidden();
        await expect(lit).toHaveText([titles()[1]!, titles()[4]!]);
        await visitor.locator("[data-project]:visible").first().click();
        await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(titles()[1]!);
      }));

    await test.step("P-07 : sur téléphone, les projets s'ouvrent sous la compétence", () =>
      visit(browser, { viewport: phone }, async (visitor) => {
        await visitor.goto("/en/about");
        await expect(button(visitor, "Python")).toHaveAttribute("aria-expanded", "true");
        await expect(visitor.getByRole("link", { name: works[5].english })).toBeVisible();
        await button(visitor, "Python").click();
        await expect(visitor.getByRole("link", { name: works[5].english })).toBeHidden();
        await button(visitor, "SQL").click();
        await expect(visitor.getByRole("link", { name: works[5].english })).toBeVisible();
        await expect(visitor.locator("[data-skills-status]")).toHaveText(`SQL: ${works[5].english}`);
        const domain = visitor.locator("[data-domain] h3 button").first();
        await domain.click();
        await expect(domain).toHaveAttribute("aria-expanded", "false");
        await expect(button(visitor, "SQL")).toBeHidden();
      }));

    await test.step("P-03, P-05 : les fils passent par le parcours", () =>
      visit(browser, {}, async (visitor) => {
        for (const [path, dots] of [["/fr/a-propos", 2], ["/fr/realisations", 1]] as const) {
          await visitor.goto(path);
          const thread = visitor.locator("[data-career] > .fil");
          await expect(thread.locator("path").first()).toHaveAttribute("d", /^M.+C/);
          await expect(thread.locator("circle[stroke='var(--fond)'], circle[fill='var(--fond)'][stroke='var(--gris-moyen)']")).toHaveCount(dots);
        }
        // Un trait épais pour chacun des deux stages, et leur durée à côté.
        await expect(visitor.locator("[data-career] > .fil path[stroke='var(--bleu)']")).toHaveCount(2);
        await expect(visitor.locator(".duree")).toHaveText(["Δt = 4 mois", "Δt = 2 mois"]);
        await visitor.getByRole("link", { name: /votre entreprise/ }).click();
        await visitor.waitForURL("**/fr/contact");
      }));

    await test.step("Sans JavaScript, tout est montré", () =>
      visit(browser, { javaScriptEnabled: false }, async (visitor) => {
        await visitor.goto("/fr/realisations");
        await expect(shown(visitor)).toHaveText(titles());
        await expect(visitor.locator("[data-filters], [data-more]")).toHaveCount(2);
        await expect(visitor.locator("[data-filters]:visible, [data-more]:visible")).toHaveCount(0);
        await visitor.goto("/fr/a-propos");
        await expect(visitor.locator("[data-domain] h3:visible")).toHaveText(["Données et statistiques", "Vision et langage"]);
        await expect(visitor.locator("[data-skill] a:visible")).toHaveCount(6);
        await expect(visitor.locator("[data-help]:visible, [data-proofs].preuves-projets:visible")).toHaveCount(0);
      }));

    await test.step("R-22 : un lien partagé vers un projet montre son image, et les autres pages celle du site", () =>
      visit(browser, {}, async (visitor) => {
        const shared = async (path: string) => {
          await visitor.goto(path);
          const address = await visitor.locator("meta[property='og:image']").getAttribute("content");
          return visitor.evaluate(async (source) => {
            const image = Object.assign(new Image(), { src: new URL(source).pathname });
            await image.decode();
            const canvas = Object.assign(document.createElement("canvas"), { width: image.naturalWidth, height: image.naturalHeight });
            const context = canvas.getContext("2d")!;
            context.drawImage(image, 0, 0);
            const colorAt = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3);
            return { size: [image.naturalWidth, image.naturalHeight], picture: colorAt(1100, 140), below: colorAt(20, 600) };
          }, address!);
        };
        await visitor.goto("/fr/realisations");
        const project = await shared((await visitor.locator("[data-cards] a").first().getAttribute("href"))!);
        const site = await shared("/fr/realisations");
        expect([project.size, site.size]).toEqual([[1200, 630], [1200, 630]]);
        // Le haut du dessin est l'image du projet, le bas est le fond sombre de la charte.
        for (const [found, expected] of [[project.picture, [185, 200, 242]], [project.below, [16, 16, 18]], [site.below, [252, 252, 252]]] as const) {
          found.forEach((value, i) => expect(Math.abs(value - expected[i]!), `${found} au lieu de ${expected}`).toBeLessThanOrEqual(8));
        }
      }));

    await test.step("P-02 : le CV se télécharge", () =>
      visit(browser, {}, async (visitor) => {
        await visitor.goto("/fr/a-propos");
        const download = visitor.waitForEvent("download");
        await visitor.getByRole("link", { name: "Télécharger mon CV" }).click();
        expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
      }));

    await test.step("P-04, P-05, U-04 : trente projets, sur les trois tailles d'écran", async () => {
      const all = [...titles(), ...(await addOlderProjects(page, 30))];
      for (const [viewport, step] of [[wide, 9], [{ width: 768, height: 1024 }, 8], [phone, 5]] as const) {
        await visit(browser, { viewport }, async (visitor) => {
          await visitor.goto("/fr/realisations");
          for (let count: number = step; count < all.length; count += step) {
            await expect(shown(visitor), `${viewport.width} pixels`).toHaveText(all.slice(0, count));
            await button(visitor, "Afficher plus de projets").click();
          }
          await expect(shown(visitor), `${viewport.width} pixels`).toHaveText(all);
          await expect(button(visitor, "Afficher plus de projets")).toBeHidden();
          // Le nom, la phrase, l'image ou le dessin, la date et les catégories : rien ne manque sur une carte.
          const incomplete = await visitor.locator("[data-cards] > *").evaluateAll((cards) =>
            cards
              .filter((card) => {
                const texts = ["h3", "p", ".details > :first-child", ".details > .nb"].map((part) => card.querySelector(part)?.textContent?.trim());
                return texts.some((found) => !found) || !card.querySelector(".cadre img, .couverture svg");
              })
              .map((card) => card.textContent),
          );
          expect(incomplete).toEqual([]);
        });
      }
    });

    await emptySite(page);
  });
});

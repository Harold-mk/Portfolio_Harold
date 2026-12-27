import { AxeBuilder } from "@axe-core/playwright";
import { type Browser, type BrowserContextOptions, type Page, expect, test } from "@playwright/test";
import { type Block, blocks } from "./article.ts";
import { type article, admin, call, signInForReal, tags as usualTags, withAccount } from "./admin.ts";
import { addPictures, fillBlog, publishArticle, read, titles, written } from "./blog.ts";
import { modes, tooSmallWhenZoomed, tooWideWhenSpaced } from "./pages.ts";
import { emptySite } from "./portfolio.ts";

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

test("Blog et article : axe, tailles, étiquettes, lecture, clavier, et sans JavaScript", async ({ page, browser, browserName }) => {
  test.setTimeout(300_000);
  await withAccount(async () => {
    await signInForReal(page);
    await emptySite(page);
    const tags = (await call<{ name: string }[]>(page, "/api/tags")).body.map(({ name }) => name);

    await test.step("U-08 : sans article, le blog le dit et l'accueil n'en parle pas", () =>
      visit(browser, {}, async (visitor) => {
        await visitor.goto("/fr/blog");
        await expect(visitor.getByText("Aucun article pour l’instant.")).toBeVisible();
        await expect(visitor.locator("[data-blog]")).toHaveCount(0);
        await visitor.goto("/en/blog");
        await expect(visitor.getByText("No articles yet.")).toBeVisible();
        await visitor.goto("/fr");
        await expect(visitor.getByRole("heading", { name: "Mes derniers articles" })).toHaveCount(0);
      }));

    await test.step("U-08, V-09 : un seul article est montré en grand, sans liste, sans filtre et sans bouton", async () => {
      const [only] = await fillBlog(page, 1);
      for (const viewport of [wide, { width: 768, height: 1024 }, phone]) {
        await visit(browser, { viewport }, async (visitor) => {
          await visitor.goto("/fr/blog");
          await expect(visitor.locator("[data-latest]")).toContainText(titles()[0]!);
          await expect(visitor.locator("[data-filters]:visible, [data-month]:visible, [data-more]:visible")).toHaveCount(0);
          await visitor.goto("/fr");
          await expect(visitor.locator("main .article--court")).toHaveCount(1);
        });
      }
      await call(page, `/api/articles/${only!.id}/delete`, {});
    });

    const online = await fillBlog(page);
    const [full, short, edge] = [online[0]!.addresses, online[1]!.addresses, online[2]!.addresses];

    await test.step("Q-06 : axe ne signale rien", () =>
      Promise.all(
        [wide, phone].map((viewport) =>
          visit(browser, { viewport }, async (visitor) => {
            for (const path of ["/fr/blog", "/en/blog", full.french, full.english, edge.french]) {
              await (path.split("/").length > 3 ? read(visitor, path) : visitor.goto(path));
              for (const colorScheme of modes) {
                await visitor.emulateMedia({ colorScheme, reducedMotion: "reduce" });
                const { violations } = await new AxeBuilder({ page: visitor })
                  .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
                  .analyze();
                expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.target).join(" | ")}`), path).toEqual([]);
              }
            }
          }),
        ),
      ));

    await test.step("Q-03 : rien ne dépasse, et tout se touche facilement", () =>
      visit(browser, {}, async (visitor) => {
        for (const path of ["/fr/blog", "/en/blog", full.french, full.english, short.french, edge.french]) {
          await (path.split("/").length > 3 ? read(visitor, path) : visitor.goto(path));
          await visitor.evaluate(() => document.fonts.ready);
          for (const width of [360, 600, 768, 1159, 1160, 1440]) {
            await visitor.setViewportSize({ width, height: 830 });
            const found = await visitor.evaluate(() => {
              const name = (element: Element) => `${element.tagName}.${element.className} ${element.textContent?.trim().slice(0, 30)}`;
              // Un tableau et un code défilent seuls dans leur cadre, et les valeurs d'un graphique ne se voient pas. Un lien au milieu d'une phrase garde la hauteur de sa ligne.
              const visible = [...document.querySelectorAll("main *")].filter((element) => !element.closest("svg, math, .lu, [data-scroll], [data-values]") && element.checkVisibility());
              return {
                scroll: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
                tooWide: visible.filter((element) => {
                  const { left, right } = element.getBoundingClientRect();
                  return right > document.documentElement.clientWidth + 0.5 || left < -0.5;
                }).map(name),
                tooSmall: visible.filter((element) => element.matches("a:not(p a), button") && element.getBoundingClientRect().height < 44).map(name),
              };
            });
            expect(found, `${path}, ${width} pixels`).toEqual({ scroll: 0, tooWide: [], tooSmall: [] });
            // Un tableau et un code ne s'écrivent jamais plus gros que le texte autour.
            const bigger = await visitor.locator("[data-text] :is(table, pre, .code-tete, .legende)").evaluateAll((all) =>
              all.filter((element) => parseFloat(getComputedStyle(element).fontSize) > parseFloat(getComputedStyle(element.closest("[data-text]")!).fontSize)).map(({ tagName }) => tagName),
            );
            expect(bigger, `${path}, ${width} pixels`).toEqual([]);
          }
        }
      }));

    await test.step("Q-04 : un texte à lire double à 200 %, et rien ne dépasse avec des lettres espacées", () =>
      visit(browser, {}, async (visitor) => {
        // Les tailles ne dépendent pas du navigateur : un seul suffit, comme dans zoom.spec.ts.
        for (const path of browserName === "chromium" ? ["/fr/blog", "/en/blog", full.french, full.english, edge.french] : []) {
          await (path.split("/").length > 3 ? read(visitor, path) : visitor.goto(path));
          await visitor.evaluate(() => document.fonts.ready);
          for (const width of [320, 390, 768, 1160, 1440]) {
            await visitor.setViewportSize({ width, height: 830 });
            expect.soft(await tooWideWhenSpaced(visitor), `${path}, ${width} pixels`).toEqual([]);
          }
          if (path === "/fr/blog" || path === full.french) {
            expect(await tooSmallWhenZoomed(visitor), path).toEqual([]);
          }
        }
      }));

    await test.step("U-08, B-03 : les articles se trient par étiquette et s'affichent huit par huit", () =>
      visit(browser, {}, async (visitor) => {
        await visitor.goto("/fr/blog");
        const shown = visitor.locator("[data-months] h4:visible");
        const latest = visitor.locator("[data-latest]");
        const status = visitor.locator("[data-list-status]");
        await expect(latest).toContainText(titles()[0]!);
        await expect(latest).toContainText("nouveau");
        await expect(shown).toHaveText(titles().slice(1, 9));
        // Une étiquette sans article n'apparaît pas.
        await expect(visitor.locator("[data-filters] button")).toHaveCount(5);

        await button(visitor, "Afficher plus d’articles").focus();
        await visitor.keyboard.press("Enter");
        await expect(shown).toHaveText(titles().slice(1, 17));
        await expect(visitor.getByRole("link", { name: new RegExp(`^${titles()[9]}`) })).toBeFocused();
        await expect(status).toHaveText("De nouveaux articles sont affichés.");
        await button(visitor, "Afficher plus d’articles").click();
        await expect(shown).toHaveText(titles().slice(1));
        await expect(button(visitor, "Afficher plus d’articles")).toBeHidden();

        const filters = visitor.locator("[data-filters] button");
        await filters.nth(1).focus();
        await visitor.keyboard.press("Space");
        await expect(latest).toBeHidden();
        await expect(shown).toHaveText(titles(0).slice(0, 8));
        await expect(filters.nth(1)).toHaveAttribute("aria-pressed", "true");
        await expect(filters.nth(0)).toHaveAttribute("aria-pressed", "false");
        await expect(status).toHaveText(`Articles affichés\u00a0: ${(await filters.nth(1).textContent())!.trim()}.`);
        for (const kind of [1, 2, 4]) {
          await visitor.getByRole("button", { name: tags[kind]!, exact: true }).click();
          await expect(shown).toHaveText(titles(kind).slice(0, 8));
        }
        await filters.nth(0).click();
        await expect(latest).toBeVisible();
        await expect(shown).toHaveText(titles().slice(1, 9));

        // L'étiquette d'un article mène au blog déjà trié.
        await visitor.goto(online[3]!.addresses.french);
        await visitor.locator(".article-tete .meta a").first().click();
        await expect(shown).toHaveText(titles(4));
      }));

    await test.step("B-01 : le sommaire suit la lecture, et les définitions ne se touchent pas", () =>
      visit(browser, {}, async (visitor) => {
        await read(visitor, full.french);
        const summary = visitor.locator("[data-summary]");
        await expect(summary.getByRole("link")).toHaveText(["Mesurer l’erreur", "Voir l’erreur baisser", "Écrire le calcul", "Ce qu’il faut retenir"]);
        await summary.getByRole("link", { name: "Écrire le calcul" }).click();
        await expect(summary.locator("[aria-current]")).toHaveText("Écrire le calcul");
        await visitor.evaluate(() => scrollTo(0, 0));
        await expect(summary.locator("[aria-current]")).toHaveText("Mesurer l’erreur");
        // Sur un petit portable, la marge est plus étroite : une définition y prend plus de lignes.
        for (const viewport of [{ width: 1160, height: 640 }, { width: 1366, height: 643 }, wide]) {
          await visitor.setViewportSize(viewport);
          await expect.poll(() => visitor.evaluate(() => {
            const boxes = [...document.querySelectorAll(".glose, .large")].map((element) => element.getBoundingClientRect());
            return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length;
          }), `${viewport.width} pixels`).toBe(0);
        }
        // Deux titres ne font pas un sommaire.
        await read(visitor, short.french);
        await expect(visitor.locator("[data-text] h2")).toHaveCount(2);
        await expect(summary).toHaveCount(0);
      }));

    await test.step("B-01 : dix titres, une puis trois courbes, des valeurs négatives, et des formules dans une phrase", () =>
      visit(browser, {}, async (visitor) => {
        for (const viewport of [wide, { width: 360, height: 740 }]) {
          await visitor.setViewportSize(viewport);
          await read(visitor, edge.french);
          await expect(visitor.locator("[data-summary] a")).toHaveCount(10);
          const charts = visitor.locator("[data-chart]");
          await expect(charts.locator("svg")).toHaveCount(2);
          await expect(charts.nth(0).locator("[data-curve]")).toHaveCount(1);
          await expect(charts.nth(1).locator("[data-curve]")).toHaveCount(3);
          for (const chart of await charts.all()) {
            await expect(chart.locator("[data-curve][stroke='var(--bleu)']")).toHaveCount(1);
            // Les noms écrits au bout des courbes restent dans le cadre et ne se touchent pas.
            const names = await chart.evaluate((figure) => {
              const frame = figure.querySelector("[data-frame]")!.getBoundingClientRect();
              const boxes = [...new Set([...figure.querySelectorAll<SVGTextElement>("[data-name]")].map(({ dataset }) => dataset.name))].map((name) => {
                const lines = [...figure.querySelectorAll(`[data-name="${name}"]`)].map((line) => line.getBoundingClientRect());
                return { top: Math.min(...lines.map(({ top }) => top)), bottom: Math.max(...lines.map(({ bottom }) => bottom)), right: Math.max(...lines.map(({ right }) => right)) };
              }).sort((a, b) => a.top - b.top);
              return {
                // Le trait d'une lettre écrite à la main sort un peu de sa case.
                out: boxes.filter(({ right }) => right > frame.right + 2).length,
                orders: boxes.slice(1).map(({ top }, i) => top > (boxes[i]!.top + boxes[i]!.bottom) / 2),
              };
            });
            expect(names.out).toBe(0);
            expect(names.orders.every(Boolean)).toBe(true);
          }
          await expect(charts.nth(0).locator("svg")).toContainText("-4");
          // La ponctuation suit la formule sur la même ligne.
          const alone = await visitor.locator("[data-text] .nb:has(math)").evaluateAll((all) => all.filter((element) => element.getClientRects().length > 1).length);
          expect(alone).toBe(0);
          await expect(visitor.locator("[data-text] .nb:has(math)")).toHaveCount(3);
          await expect(visitor.locator(".citation .auteur")).toHaveCount(0);
        }
      }));

    await test.step("B-01 : un graphique se lit au clavier, une image s'ouvre en grand, un code se copie", () =>
      visit(browser, browserName === "chromium" ? { permissions: ["clipboard-read", "clipboard-write"] } : {}, async (visitor) => {
        await read(visitor, full.french);
        const curves = visitor.getByRole("img", { name: "L’erreur baisse, puis se stabilise vers 0,6." });
        await curves.scrollIntoViewIfNeeded();
        await visitor.keyboard.press("Tab");
        await curves.focus();
        await visitor.keyboard.press("Home");
        const bubble = visitor.locator(".bulle");
        await expect(bubble).toContainText("Étape 1");
        await visitor.keyboard.press("ArrowRight");
        await visitor.keyboard.press("ArrowRight");
        // Une valeur absente se montre par un tiret.
        await expect(bubble).toContainText("Validation–");
        await visitor.keyboard.press("Escape");
        await expect(bubble).not.toHaveClass(/la/);
        // Les courbes remplacent le tableau de leurs valeurs, qui reste lu par un lecteur d'écran.
        expect(await visitor.locator("[data-values]").boundingBox()).toMatchObject({ width: 1, height: 1 });

        const second = visitor.getByRole("button", { name: /Image deux/ });
        await second.focus();
        await visitor.keyboard.press("Enter");
        const lens = visitor.getByRole("dialog");
        await expect(lens).toBeVisible();
        await visitor.keyboard.press("ArrowRight");
        await visitor.keyboard.press("Escape");
        await expect(lens).toBeHidden();
        await expect(visitor.getByRole("button", { name: /Image trois/ })).toBeFocused();

        const code = blocks([]).find(({ kind }) => kind === "CODE")!.text as string;
        // Des signes HTML s'affichent sans s'exécuter.
        await expect(visitor.locator(".code code")).toHaveText(code, { useInnerText: true });
        await expect(visitor.locator(".code code b")).toHaveCount(0);
        await button(visitor, "Copier").click();
        await expect(button(visitor, "Copié")).toBeVisible();
        if (browserName === "chromium") {
          expect(await visitor.evaluate(() => navigator.clipboard.readText())).toBe(code);
        }
        await expect(button(visitor, "Copier")).toBeVisible();
      }));

    await test.step("B-01 : sur un téléphone, le sommaire se déplie et un tableau large défile seul", () =>
      visit(browser, { viewport: { width: 360, height: 740 } }, async (visitor) => {
        await read(visitor, full.french);
        const link = visitor.locator("[data-summary]").getByRole("link", { name: "Voir l’erreur baisser" });
        await expect(link).toBeHidden();
        await visitor.locator("[data-summary] summary").click();
        await link.click();
        await expect(link).toBeHidden();
        await expect(visitor.getByRole("heading", { name: "Voir l’erreur baisser" })).toBeInViewport();
        const table = visitor.getByRole("group", { name: /^Tableau/ });
        expect(await table.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
        await table.focus();
        await visitor.keyboard.press("ArrowRight");
        await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
        expect(await visitor.evaluate(() => scrollX)).toBe(0);
      }));

    await test.step("V-09 : l'accueil montre les trois derniers articles", () =>
      visit(browser, {}, async (visitor) => {
        for (const path of ["/fr", "/en"]) {
          await visitor.goto(path);
          await expect(visitor.locator("main .article--court b")).toContainText(titles().slice(0, 3));
        }
        await expect(visitor.locator("main form")).toHaveCount(0);
      }));

    await test.step("B-09, Q-01, B-08 : la page anglaise dit que l'article est en français, et rien ne se commente", () =>
      visit(browser, {}, async (visitor) => {
        await read(visitor, full.english);
        await expect(visitor.locator("html")).toHaveAttribute("lang", "en");
        await expect(visitor.getByRole("heading", { level: 1 })).toHaveAttribute("lang", "fr");
        await expect(visitor.locator("[data-text]")).toHaveAttribute("lang", "fr");
        await expect(visitor.locator(".article-tete .meta")).toContainText("In French");
        await expect(visitor.locator(".article-tete .meta")).toContainText(/min read/);
        await expect(visitor.locator("form, textarea")).toHaveCount(0);
        // Pour Google, la page française est la principale.
        await expect(visitor.locator("link[rel=canonical]")).toHaveAttribute("href", new RegExp(`${full.french}$`));
        await visitor.goto("/en/blog");
        await expect(visitor.getByText("Articles in French.")).toBeVisible();
      }));

    await test.step("Sans JavaScript, rien ne manque", () =>
      visit(browser, { javaScriptEnabled: false }, async (visitor) => {
        await visitor.goto("/fr/blog");
        await expect(visitor.locator("[data-months] h4:visible")).toHaveText(titles().slice(1));
        await expect(visitor.locator("[data-filters]:visible, [data-more]:visible")).toHaveCount(0);
        await visitor.goto(full.french);
        await expect(visitor.locator("[data-values] tbody tr:visible")).toHaveCount(5);
        for (const viewport of [{ width: 360, height: 740 }, wide]) {
          await visitor.setViewportSize(viewport);
          expect((await visitor.locator("[data-chart] [data-frame]").boundingBox())?.height ?? 0, `${viewport.width}`).toBe(0);
        }
        await expect(visitor.getByRole("note")).toHaveCount(3);
        await expect(visitor.locator("[data-summary] a:visible")).toHaveCount(4);
        await expect(visitor.locator("[data-copy]:visible")).toHaveCount(0);
      }));

    await test.step("B-01 : si le script d'un graphique n'arrive pas, le tableau de ses valeurs prend la place", async () => {
      const context = await browser.newContext({ reducedMotion: "reduce", viewport: wide, baseURL: admin.replace("admin.", "") });
      const visitor = await context.newPage();
      const problems: string[] = [];
      visitor.on("pageerror", (error) => problems.push(String(error)));
      await visitor.route("**/assets/js/chart*.js", (route) => route.abort());
      await visitor.goto(full.french);
      const values = visitor.locator("[data-values]");
      for (const viewport of [wide, { width: 360, height: 740 }]) {
        await visitor.setViewportSize(viewport);
        await expect.poll(async () => (await values.boundingBox())!.height).toBeGreaterThan(150);
        await expect(values.locator("tbody tr:visible")).toHaveCount(5);
        // Ni l'espace vide du dessin, ni défilement en largeur.
        expect(await visitor.locator("[data-chart] [data-frame]").evaluate((frame) => frame.getBoundingClientRect().height)).toBe(0);
        expect(await visitor.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await visitor.locator("[data-chart]").screenshot({ path: test.info().outputPath(`tableau-${viewport.width}.png`) });
      }
      const { violations } = await new AxeBuilder({ page: visitor }).include("[data-chart]").analyze();
      expect(violations.map(({ id }) => id)).toEqual([]);
      expect(problems).toEqual([]);
      await context.close();
    });

    await test.step("R-21 : une compétence mène à son article, tant qu'il est en ligne", async () => {
      const text = (word: string) => ({ fr: word, en: word });
      const [domain] = (await call<{ id: string }[]>(page, "/api/domains", { domains: [{ name: text("Données"), formula: "" }] })).body;
      const linked = await call(page, "/api/skills", { domain: domain!.id, name: text("Descente"), projects: [], place: 0, article: online[1]!.id });
      expect(linked.status, JSON.stringify(linked.body)).toBeLessThan(300);
      await visit(browser, {}, async (visitor) => {
        await visitor.goto("/fr/a-propos");
        await visitor.getByRole("link", { name: "Descente" }).click();
        await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(titles()[1]!);
        await call(page, `/api/articles/${online[1]!.id}/withdraw`, {});
        await visitor.goto("/fr/a-propos");
        await expect(visitor.getByText("Descente").first()).toBeVisible();
        await expect(visitor.getByRole("link", { name: "Descente" })).toHaveCount(0);
        // B-03 : le retrait du seul article d'une étiquette la fait disparaître du blog.
        await call(page, `/api/articles/${online[3]!.id}/withdraw`, {});
        await visitor.goto("/fr/blog");
        await expect(visitor.locator("[data-filters] button")).toHaveCount(4);
      });
    });

    await emptySite(page);
  });
});

/** Des formules courantes, avec ce qui prouve que chacune est bien dessinée. */
const formulas = [
  "z = \\frac{x - \\mu}{\\sigma}",
  "\\hat{\\theta} = \\underset{\\theta}{\\arg\\min} \\; L(\\theta)",
  "\\bar{x} = \\frac{1}{n} \\sum_{i=1}^{n} x_i",
  "f : \\mathbb{R}^n \\to \\mathbb{R}",
  "p = \\frac{e^{z_i}}{\\sum_{j} e^{z_j}}",
  "d = \\sqrt{(a - b)^2 + c^2}",
  "A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}",
  "g(x) = \\begin{cases} x & x > 0 \\\\ 0 & \\text{sinon} \\end{cases}",
  "F = \\int_{a}^{b} f(x) \\, dx",
  "\\mathcal{L} = - \\mathbb{E}[\\log p(x)]",
  "\\text{Précision} = \\frac{VP}{VP + FP}",
  "\\hat{\\theta} = \\argmin_{\\theta} L(\\theta)",
];

test("U-10, B-01, R-19, SEC-13 : un article s'écrit avec ses formules, se publie, change, puis quitte le site", async ({ page, browser, browserName }) => {
  test.setTimeout(180_000);
  await withAccount(async () => {
    await signInForReal(page);
    await emptySite(page);
    const problems: string[] = [];
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(String(error)));
    const [cover] = await addPictures(page);
    const title = `Article de ${browserName}`;
    const formula = (latex: string): Block => ({ kind: "FORMULA", latex, terms: [], key: -1, spoken: `Formule ${formulas.indexOf(latex) + 1}.` });
    const content = { title, phrase: "Une phrase.", tags: [], cover, blocks: [{ kind: "PARAGRAPH", html: "Un début." }, ...formulas.map(formula)] };
    const { body: created } = await call<typeof article>(page, "/api/articles", { content });
    const site = admin.replace("admin.", "");
    const visitor = await browser.newPage({ reducedMotion: "reduce", baseURL: site });
    const visitStatus = async (path: string) => (await visitor.goto(path))!.status();
    const online = created.addresses.french;
    expect(await visitStatus(online)).toBe(404);
    expect((await visitor.goto(`${admin}/fr/apercu/articles/${created.id}`))!.status()).toBe(404);

    // Chaque formule est écrite dans l'éditeur, qui la calcule. Le serveur la nettoie.
    await page.goto(`${admin}/articles/${created.id}`);
    const latex = page.getByLabel("Formule, avec les boutons ou en LaTeX");
    for (const [i, written] of formulas.entries()) {
      await page.getByRole("button", { name: "Modifier la formule" }).nth(i).click();
      await latex.fill("");
      await latex.fill(written);
      await expect(page.getByRole("alert")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(latex).toHaveCount(0);
    }
    await button(page, "Publier").click();
    // Il manque l'étiquette : la liste y mène.
    await page.getByRole("dialog").getByRole("button", { name: "Une étiquette" }).click();
    await page.getByLabel(usualTags[0]!.name, { exact: true }).check();
    await button(page, "Publier").click();
    await expect(page.getByRole("dialog")).toContainText("1\u00a0min de lecture, à l’adresse");
    await expect(page.getByRole("dialog")).toContainText(online.split("/").at(-1)!);
    await page.getByRole("dialog").getByRole("button", { name: "Publier" }).click();
    await expect(page.getByText("L’article est en ligne.")).toBeVisible();

    expect(await visitStatus(online)).toBe(200);
    await read(visitor, online);
    const drawn = visitor.locator(".formule");
    await expect(drawn).toHaveCount(formulas.length);
    await expect(drawn.nth(3)).toContainText("ℝ");
    await expect(drawn.nth(9)).toContainText("ℒ");
    await expect(drawn.nth(9)).toContainText("𝔼");
    await expect(drawn.nth(10)).toContainText("Précision");
    /** Les places de chaque élément de ce nom, dans une formule. */
    const places = (index: number, name: string) =>
      drawn.nth(index).locator(name).first().evaluate((element) => [...element.children].map((child) => {
        const { x, y, width, height } = child.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2, width, height };
      }));
    for (const index of [0, 2, 4, 10]) {
      const [above, below] = await places(index, "mfrac");
      expect(above!.y, formulas[index]).toBeLessThan(below!.y);
    }
    // La lettre du dessous est sous « arg min », et centrée, dans les deux écritures.
    for (const index of [1, 11]) {
      const [word, under] = await places(index, "munder");
      expect(under!.y, formulas[index]).toBeGreaterThan(word!.y);
      expect(Math.abs(under!.x - word!.x), formulas[index]).toBeLessThan(word!.width / 4);
    }
    for (const index of [6, 7]) {
      const [first, second] = await places(index, "mtable");
      expect(first!.y, formulas[index]).toBeLessThan(second!.y);
    }
    const tooWide = await drawn.evaluateAll((all) => all.filter((element) => element.scrollWidth > element.clientWidth + 1).length);
    expect(tooWide).toBe(0);
    await expect(visitor.locator("merror, annotation, .formule script")).toHaveCount(0);
    await visitor.screenshot({ path: test.info().outputPath("formules.png"), fullPage: true });

    // L'aperçu montre la dernière phrase écrite, la page en ligne garde l'ancienne.
    await page.getByLabel("Phrase de présentation").fill("Une phrase toute neuve.");
    await button(page, "Aperçu").click();
    const preview = page.frameLocator("iframe");
    await expect(preview.getByText("Une phrase toute neuve.")).toBeVisible();
    await button(page, "Fermer").click();
    await visitor.reload();
    await expect(visitor.getByText("Une phrase toute neuve.")).toHaveCount(0);
    await button(page, "Mettre à jour").click();
    await expect(page.getByText("Le site est à jour.")).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByText("Une phrase toute neuve.")).toBeVisible();

    await button(page, "Retirer du site").click();
    await page.getByRole("dialog").getByRole("button", { name: "Retirer" }).click();
    await expect(page.getByText("L’article n’est plus sur le site.")).toBeVisible();
    expect(await visitStatus(online)).toBe(404);
    await button(page, "Supprimer").click();
    await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Article supprimé.")).toBeVisible();
    await expect(page).toHaveURL(`${admin}/articles`);
    // SEC-10 : l'éditeur entier fonctionne avec la règle du site.
    expect(problems).toEqual([]);
    await visitor.close();
    await emptySite(page);
  });
});

test("SEC-07, SEC-10 : un article piégé, envoyé sans passer par l'éditeur, n'exécute rien", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await withAccount(async () => {
    await signInForReal(page);
    await emptySite(page);
    const [cover, picture] = await addPictures(page);
    const tag = (await call<{ id: string }[]>(page, "/api/tags")).body[0]!.id;
    const trap = '<img src=x onerror="document.title=1"><script>document.title=1</script><svg onload="document.title=1"></svg>';
    const math = `<math href="javascript:document.title=1"><mi onclick="document.title=1">x</mi><annotation-xml encoding="text/html">${trap}</annotation-xml><mtext>${trap}</mtext></math>`;
    const online = await publishArticle(page, {
      title: `Piège ${trap}`,
      phrase: trap,
      tags: [tag],
      cover: cover!,
      blocks: [
        { kind: "PARAGRAPH", html: `Un mot ${trap} <a href="javascript:document.title=1" style="position:fixed">lien</a> <dfn data-word='"><script>' data-note="${trap.replaceAll('"', "&quot;")}">mot</dfn> ${math}` },
        { kind: "FORMULA", latex: "x", terms: [{ mathml: math, label: trap, operator: false }], key: 0, spoken: trap },
        { kind: "PICTURES", pictures: [{ image: picture!, name: trap, value: trap }], caption: trap },
        { kind: "CHART", title: trap, axis: trap, marks: ["1", trap], curves: [{ name: trap, values: [1, 2] }], key: 0, caption: trap, spoken: trap },
        { kind: "TABLE", rows: [[trap, "A"], ["1", trap]], caption: trap },
        { kind: "CODE", language: trap, text: trap },
        { kind: "TAKEAWAYS", items: [trap] },
      ],
    });
    const problems: string[] = [];
    const visitor = await browser.newPage({ reducedMotion: "reduce", baseURL: admin.replace("admin.", "") });
    visitor.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    visitor.on("pageerror", (error) => problems.push(String(error)));
    for (const path of [online.addresses.french, online.addresses.english, "/fr/blog", "/fr"]) {
      // Un graphique dessiné peut aussi porter un piège : il est attendu avant le contrôle.
      await (path.split("/").length > 3 ? read(visitor, path) : visitor.goto(path));
      expect(await visitor.evaluate(() => document.title), path).not.toBe("1");
      const found = await visitor.locator("main").evaluate((main) => ({
        traps: main.querySelectorAll("script, img[src=x], svg[onload], annotation-xml, [style*=fixed], a[href^=javascript], math[href]").length,
        gestures: [...main.querySelectorAll("*")].filter((element) => [...element.attributes].some(({ name }) => name.startsWith("on"))).length,
      }));
      expect(found, path).toEqual({ traps: 0, gestures: 0 });
    }
    // L'éditeur aussi ouvre cet article sans rien exécuter.
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    await page.goto(`${admin}/articles/${online.id}`);
    await expect(page.getByRole("textbox", { name: "Texte de l’article" })).toBeVisible();
    await page.getByRole("button", { name: "Modifier la formule" }).click();
    expect(await page.title()).not.toBe("1");
    expect(problems).toEqual([]);
    await visitor.close();
    await emptySite(page);
  });
});

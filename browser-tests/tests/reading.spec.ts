import { expect, test } from "@playwright/test";
import { admin, signInForReal, withAccount } from "./admin.ts";
import { fillBlog, read, written } from "./blog.ts";
import { inOtherLanguage, languages, lostByKeyboard, pages } from "./pages.ts";
import { emptySite, fillSite } from "./portfolio.ts";

// Les noms propres des contenus inventés et de l'hébergeur : ils ne se traduisent pas.
const names = ["Atelier Nord", "Atelier Sud", "Ville du Nord", "École du Nord", "École du Sud", "Lille Métropole"];

test("Q-01, Q-05, Q-04 : chaque page d'un site rempli est dans sa langue, se présente à Google et s'utilise au clavier", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await withAccount(async () => {
    await signInForReal(page);
    await fillSite(page);
    // Quatre articles suffisent : le premier a tous les éléments, et le troisième les cas limites.
    await fillBlog(page, 4);
    const site = admin.replace("admin.", "");
    const context = await browser.newContext({ baseURL: site, locale: "fr-FR", reducedMotion: "reduce", viewport: { width: 1440, height: 830 } });
    const visitor = await context.newPage();

    const plan = await (await visitor.request.get("/sitemap.xml")).text();
    const listed = [...plan.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, address]) => new URL(address!).pathname);
    expect(listed).toEqual(expect.arrayContaining(pages.filter(({ name }) => name !== "composants").flatMap(({ fr, en }) => [fr, en])));

    // Le plan ne cite un article que dans sa page française : sa page anglaise est lue aussi.
    const waiting = [...listed];
    const seen = new Map<string, { language: string; title: string; description: string; others: string[] }>();
    for (let path = waiting.shift(); path; path = waiting.shift()) {
      if (seen.has(path)) {
        continue;
      }
      const isArticle = path.includes("/blog/");
      expect((await visitor.request.get(path)).status(), path).toBe(200);
      await (isArticle ? read(visitor, path) : visitor.goto(path));
      const head = await visitor.evaluate(() => ({
        language: document.documentElement.lang,
        title: document.title,
        description: document.querySelector<HTMLMetaElement>("meta[name=description]")?.content ?? "",
        others: [...document.querySelectorAll<HTMLLinkElement>("link[rel=alternate][hreflang]:not([hreflang=x-default])")].map((link) => new URL(link.href).pathname),
      }));
      seen.set(path, head);
      waiting.push(...head.others);
      expect.soft(head.language, path).toBe(path.split("/")[1]);
      expect.soft(head.others, `${path} cite ses deux adresses`).toHaveLength(languages.length);
      expect.soft(head.others, path).toContain(path);

      // Un article n'existe qu'en français : sur sa page anglaise, son titre l'est aussi.
      const french = isArticle && path.startsWith("/en") ? [...written.map(({ title }) => title), "Une phrase inventée."] : [];
      expect.soft(await inOtherLanguage(visitor, [...names, ...french]), `${path} : textes dans l'autre langue`).toEqual([]);
      expect.soft(await lostByKeyboard(visitor), `${path} : au clavier`).toEqual([]);
    }
    for (const [path, { others }] of seen) {
      for (const other of others) {
        expect.soft(seen.get(other)?.others, `${other} cite aussi ${path}`).toContain(path);
      }
    }
    for (const language of languages) {
      const heads = [...seen.entries()].filter(([path, head]) => head.language === language && !path.includes("/blog/"));
      expect.soft(heads.filter(([, { title, description }]) => !title || !description).map(([path]) => path), "sans titre ou sans description").toEqual([]);
      expect.soft(new Set(heads.map(([, { title }]) => title)).size, "deux pages ont le même titre").toBe(heads.length);
      expect.soft(new Set(heads.map(([, { description }]) => description)).size, "deux pages ont la même description").toBe(heads.length);
    }
    await context.close();
    await page.goto(admin);
    await emptySite(page);
  });
});

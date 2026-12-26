import { type Page, expect } from "@playwright/test";
import { type Block, blocks, limits, words } from "./article.ts";
import { type article, call, draw, send } from "./admin.ts";

// Un blog d'essai rempli d'articles inventés. À n'utiliser qu'avec « withAccount » : le site n'est qu'à un test à la fois.

type Tag = { id: string; name: string; drawing: string };

/** Du plus récent au plus ancien, avec le rang de leurs étiquettes. Le premier a tous les éléments, le troisième les cas limites. */
export const written = [
  { title: "Comment un modèle apprend de ses erreurs", kinds: [0] },
  { title: "Ce que l’attention regarde", kinds: [1] },
  { title: "Prévoir sans se tromper de but", kinds: [2, 0] },
  { title: "Raccourcis pour gagner du temps", kinds: [4] },
  ...Array.from({ length: 14 }, (_, i) => ({ title: `Article ancien numéro ${i + 1}`, kinds: [i % 3] })),
] as const;

/** Leurs titres, tous ou ceux d'une étiquette. */
export const titles = (kind?: number) => written.filter(({ kinds }) => kind === undefined || (kinds as readonly number[]).includes(kind)).map(({ title }) => title);

export async function publishArticle(page: Page, content: Partial<typeof article.content>): Promise<typeof article> {
  const { body: created } = await call<typeof article>(page, "/api/articles", { content: { phrase: "Une phrase inventée.", tags: [], cover: null, blocks: [], ...content } });
  const answer = await call<typeof article>(page, `/api/articles/${created.id}/publish`, { version: created.version });
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body;
}

/** Cinq images : une couverture, une image large, puis trois à comparer. Toutes la même avec `same`. */
export async function addPictures(page: Page, same?: Buffer): Promise<string[]> {
  const sizes = [["couverture", 1600, 900], ["large", 1600, 1000], ["un", 800, 800], ["deux", 800, 800], ["trois", 800, 800]] as const;
  const added: string[] = [];
  for (const [i, [name, width, height]] of sizes.entries()) {
    const picture = same ?? (await draw(page, { width, height, type: "image/png", corner: "#1f4fd8", rest: ["#b9c8f2", "#d6def7", "#e6e8ee", "#c9ced9", "#eef2fd"][i]! }));
    const { id } = (await send<{ id: string }>(page, "/api/images", `${name}.png`, picture)).body;
    await call(page, `/api/images/${id}/description`, { french: `Image ${name}.`, english: "" });
    added.push(id);
  }
  return added;
}

/** Ouvre un article en ligne et attend sa mise en forme complète : ses polices, ses formules et ses graphiques. */
export async function read(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator("[data-text]")).toHaveAttribute("data-loaded");
  // Le script des graphiques arrive après le reste. Quitter la page avant lui laisse une erreur dans Firefox et Safari.
  await expect(page.locator("[data-chart]:not(:has(svg))")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

/** Met en ligne ces articles, le plus ancien d'abord. Rend leurs adresses, dans l'ordre de « written ». */
export async function fillBlog(page: Page, count: number = written.length, picture?: Buffer): Promise<(typeof article)[]> {
  const [cover, ...others] = await addPictures(page, picture);
  const tags = (await call<Tag[]>(page, "/api/tags")).body;
  const online: (typeof article)[] = [];
  const short: Block[] = [words(210), { kind: "HEADING", text: "Une partie" }, words(30), { kind: "HEADING", text: "Une autre" }, words(20)];
  for (const [i, { title, kinds }] of [...written.slice(0, count).entries()].toReversed()) {
    const content = i === 0 ? blocks(others) : i === 2 ? limits : short;
    online.unshift(await publishArticle(page, { title, tags: kinds.map((kind) => tags[kind]!.id), cover: cover!, blocks: content }));
  }
  return online;
}

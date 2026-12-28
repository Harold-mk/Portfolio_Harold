import { expect, test } from "@playwright/test";
import { screens } from "./admin.ts";
import { keyboardSizes, languages, lostByKeyboard, pages } from "./pages.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

// Les pages remplies de projets et d'articles se vérifient dans leurs propres parcours.
for (const { name, ...paths } of pages) {
  test(`Q-04 : ${name}, la touche Tab atteint tout, et le curseur se voit toujours`, async ({ page }) => {
    // Quatre parcours complets, touche après touche : Firefox y passe parfois plus de trente secondes.
    test.slow();
    for (const viewport of keyboardSizes) {
      await page.setViewportSize(viewport);
      for (const language of languages) {
        await page.goto(paths[language]);
        expect.soft(await lostByKeyboard(page), `${paths[language]}, ${viewport.width} pixels`).toEqual([]);
      }
    }
  });
}

test("A-04, Q-04 : les flèches passent par chaque bloc d'un article, et Tab atteint tous ses champs", async ({ page }) => {
  test.slow();
  await screens.article!(page);
  const text = page.getByLabel("Texte de l’article");
  const press = async (key: string) => {
    await page.keyboard.press(key);
    // Chrome peut déplacer la sélection juste après la touche.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  };
  /** Le rang du bloc où se trouve Harold, et si ce bloc est choisi en entier. */
  const place = () =>
    text.evaluate((editor) => {
      const chosen = editor.querySelector(":scope > .ProseMirror-selectednode");
      const node = chosen ?? getSelection()!.anchorNode;
      return { rank: [...editor.children].findIndex((block) => block.contains(node)), isChosen: Boolean(chosen) };
    });
  /** Les champs et les boutons d'un bloc que Tab n'atteint pas, en partant du bloc choisi. */
  const missed = async (rank: number) => {
    const block = text.locator(":scope > *").nth(rank);
    const count = await block.evaluate((element) => {
      const all = [...element.querySelectorAll<HTMLElement>("button, input, select, textarea")].filter((field) => field.tabIndex >= 0 && !field.matches(":disabled") && field.checkVisibility({ visibilityProperty: true }));
      Object.assign(window, { fields: new Set(all) });
      return all.length;
    });
    for (let i = 0; i < count + 1; i++) {
      await press("Tab");
      await page.evaluate(() => (window as unknown as { fields: Set<Element> }).fields.delete(document.activeElement!));
    }
    await text.focus();
    // Firefox laisse le curseur près du champ quitté, et l'éditeur le remet sur son bloc 20 millièmes de seconde plus tard. Aucune main
    // n'appuie avant, mais cet essai le pouvait.
    const chosen = () =>
      text.evaluate((editor) => {
        const { anchorNode, anchorOffset } = getSelection()!;
        return anchorNode === editor ? anchorOffset : [...editor.children].findIndex((other) => other.contains(anchorNode));
      });
    await expect.poll(chosen, "l'éditeur remet le curseur sur le bloc choisi").toBe(rank);
    return page.evaluate(() => [...(window as unknown as { fields: Set<Element> }).fields].map((field) => field.getAttribute("aria-label") ?? field.textContent));
  };

  await text.focus();
  await press("Control+Home");
  const last = (await text.locator(":scope > *").count()) - 1;
  const seen = [0];
  for (let i = 0; i < 80 && seen.at(-1)! < last; i++) {
    await press("ArrowDown");
    const { rank, isChosen } = await place();
    expect(rank, "la flèche du bas ne remonte jamais").toBeGreaterThanOrEqual(seen.at(-1)!);
    if (rank > seen.at(-1)!) {
      seen.push(rank);
      if (isChosen) {
        expect.soft(await missed(rank), `le bloc ${rank}`).toEqual([]);
        expect((await place()).rank, "le bloc reste choisi quand le curseur revient au texte").toBe(rank);
      }
    }
  }
  expect(seen, "aucun bloc n'est sauté").toEqual(Array.from({ length: last + 1 }, (___, rank) => rank));
});

test("A-04, Q-04 : sur un écran étroit, Tab sort du texte d'un article depuis chaque bloc choisi, sans jamais tourner en rond", async ({ page }) => {
  test.slow();
  await page.setViewportSize(keyboardSizes[1]!);
  await screens.article!(page);
  const text = page.getByLabel("Texte de l’article");
  const blocks = text.locator(":scope > *");
  const count = await blocks.count();
  type Editor = { state: { doc: { forEach: (visit: (node: { isTextblock: boolean }, at: number) => void) => void } }; commands: { setNodeSelection: (at: number) => boolean } };
  const places = await text.evaluate((element) => {
    const found: number[] = [];
    (element as unknown as { editor: Editor }).editor.state.doc.forEach((node, at) => node.isTextblock || found.push(at));
    return found;
  });
  // Une formule, des images, un graphique, un tableau, des listes, une citation et « À retenir ».
  expect(places.length).toBeGreaterThan(6);
  for (const at of places) {
    await text.focus();
    await text.evaluate((element, at) => (element as unknown as { editor: Editor }).editor.commands.setNodeSelection(at), at);
    const reached: string[] = [];
    for (let isInside = true; isInside; ) {
      await page.keyboard.press("Tab");
      const step = await page.evaluate(() => {
        const active = document.activeElement as HTMLElement;
        const isNew = !("reached" in active.dataset);
        active.dataset.reached = "";
        const name = `${active.tagName} ${(active.getAttribute("aria-label") ?? active.textContent ?? "").trim().slice(0, 30)}`;
        return { name, isNew, isInside: Boolean(active.closest(".ProseMirror")), isFrame: !active.matches(".ProseMirror, button, input, textarea") };
      });
      reached.push(step.name);
      isInside = step.isInside;
      if (isInside && step.isFrame) {
        // Firefox donne le curseur au cadre d'un tableau trop large. Une touche n'y efface pas le bloc choisi.
        await page.keyboard.press("Backspace");
        await expect.soft(blocks).toHaveCount(count, { timeout: 1000 });
      }
      if (!step.isNew) {
        expect.soft(reached, `depuis le bloc ${places.indexOf(at)}, le curseur revient sur ${step.name}`).toEqual([]);
        break;
      }
    }
    await page.evaluate(() => document.querySelectorAll<HTMLElement>("[data-reached]").forEach((element) => delete element.dataset.reached));
  }
});

test("A-04, Q-04 : depuis des mots choisis, Tab atteint chaque bouton de la barre", async ({ page }) => {
  await screens["article-barre"]!(page);
  const buttons = page.locator(".ad-bulle button");
  await expect(buttons).toHaveCount(6);
  for (const button of await buttons.all()) {
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await expect(button).not.toHaveCSS("outline-style", "none");
  }
});

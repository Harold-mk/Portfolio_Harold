import type { Page } from "@playwright/test";

// Adresses des pages publiques dans les deux langues. La page des composants s'y ajoute en développement.
export const pages = [
  { name: "accueil", fr: "/fr", en: "/en" },
  { name: "a-propos", fr: "/fr/a-propos", en: "/en/about" },
  { name: "realisations", fr: "/fr/realisations", en: "/en/work" },
  { name: "blog", fr: "/fr/blog", en: "/en/blog" },
  { name: "contact", fr: "/fr/contact", en: "/en/contact" },
  { name: "mentions-legales", fr: "/fr/mentions-legales", en: "/en/legal-notice" },
  { name: "confidentialite", fr: "/fr/politique-de-confidentialite", en: "/en/privacy-policy" },
  { name: "composants", fr: "/fr/composants", en: "/en/components" },
] as const;

export const languages = ["fr", "en"] as const;
export const modes = ["light", "dark"] as const;

/**
 * Attend une page complète avant de la photographier : ses polices, et toutes ses images.
 * Une image plus bas que l'écran ne se charge qu'à son approche. Sur un ordinateur chargé, la photo partait avant elle.
 */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((image) => {
        image.loading = "eager";
        return image.decode();
      }),
    );
  });
}

// Les écrans les plus courants, sans la place prise par les onglets, l'adresse et la barre des tâches.
const screens = [
  { width: 1366, height: 643 },
  { width: 1440, height: 775 },
  { width: 1536, height: 739 },
  { width: 1920, height: 955 },
  { width: 2560, height: 1315 },
];
const zooms = [1, 2, 3, 4, 5];

/**
 * Les textes qui ne grandissent pas assez quand un visiteur agrandit la page (Q-04). Agrandir deux fois divise la fenêtre par deux :
 * un texte lié à sa largeur perd donc d'un côté ce qu'il gagne de l'autre.
 * Un texte à lire, 26 pixels au plus, double dès 200 %. Un titre atteint aussi le double, au plus tard à 500 %, le maximum des navigateurs.
 */
export async function tooSmallWhenZoomed(page: Page): Promise<string[]> {
  const before = page.viewportSize()!;
  const problems: string[] = [];
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => [...document.body.querySelectorAll("*")].forEach((element, i) => ((element as HTMLElement).dataset.numero = `${i}`)));
  for (const screen of screens) {
    const seen: Map<string, { name: string; size: number }>[] = [];
    for (const zoom of zooms) {
      await page.setViewportSize({ width: Math.round(screen.width / zoom), height: Math.round(screen.height / zoom) });
      const texts = await page.evaluate(() =>
        [...document.body.querySelectorAll<HTMLElement>("[data-numero]")]
          .filter((element) => !element.closest(".lu, svg, script, noscript, math *, [aria-hidden=true]") && element.checkVisibility())
          .filter((element) => element.matches("math, input, textarea") || [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()))
          .map((element) => [element.dataset.numero!, `${element.tagName}.${element.className} ${element.textContent!.trim().slice(0, 30)}`, parseFloat(getComputedStyle(element).fontSize)] as const),
      );
      seen.push(new Map(texts.map(([id, name, size]) => [id, { name, size: size * zoom }])));
    }
    for (const [id, { name, size }] of seen[0]!) {
      // Le menu change de forme : un texte caché sur un petit écran n'a rien à y prouver.
      const sizes = seen.slice(1).map((texts) => texts.get(id)?.size);
      const enough = 2 * size - 0.1;
      if (size <= 26 && sizes[0] !== undefined && sizes[0] < enough) {
        problems.push(`${screen.width}, 200 % : ${name}, ${(sizes[0] / size).toFixed(2)} fois`);
      } else if (sizes.at(-1) !== undefined && Math.max(...sizes.map((value) => value ?? 0)) < enough) {
        problems.push(`${screen.width}, 500 % : ${name}, ${(Math.max(...sizes.map((value) => value ?? 0)) / size).toFixed(2)} fois`);
      }
    }
  }
  await page.setViewportSize(before);
  return problems;
}

/** Ce qui dépasse de l'écran quand un visiteur espace lui-même les lettres, les mots et les lignes (Q-04, règle 1.4.12 de WCAG 2.2). */
export async function tooWideWhenSpaced(page: Page): Promise<string[]> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }");
    document.adoptedStyleSheets = [sheet];
  });
  const found = await page.evaluate(() => {
    // Un tableau, un code et une formule défilent dans leur propre cadre. Les valeurs d'un graphique ne se voient pas, et une image
    // de décor est coupée par son cadre.
    const scrolls = (element: Element | null): boolean => !!element && element !== document.body && (/auto|scroll/.test(getComputedStyle(element).overflowX) || scrolls(element.parentElement));
    return [...document.querySelectorAll("body *")]
      .filter((element) => !element.closest("svg, .lu, [data-values], img[alt='']") && element.checkVisibility() && !scrolls(element.parentElement))
      .filter((element) => element.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
      .map((element) => `${element.tagName}.${element.className} ${element.textContent?.trim().slice(0, 30)} +${Math.round(element.getBoundingClientRect().right - document.documentElement.clientWidth)}`);
  });
  await page.evaluate(() => (document.adoptedStyleSheets = []));
  return found;
}

/** À 400 %, un ordinateur affiche la version du téléphone : elle aussi s'utilise au clavier. */
export const keyboardSizes = [{ width: 1440, height: 830 }, { width: 390, height: 640 }];

/**
 * Ce qu'un visiteur sans souris n'atteint pas avec la touche Tab, ou ne voit pas quand il y est (Q-04).
 * Chaque élément doit changer d'aspect quand il prend le curseur, et ne jamais être caché sous l'en-tête. La page se parcourt
 * vers le bas, puis vers le haut avec Maj et Tab : c'est en remontant qu'un en-tête fixe peut cacher le curseur.
 */
export async function lostByKeyboard(page: Page): Promise<string[]> {
  const count = await page.evaluate(() => {
    // Une boîte ouverte rend le reste de la page inactif.
    const place = document.querySelector("dialog:modal") ?? document.body;
    const look = (element: Element) => {
      const { outline, boxShadow, borderColor, backgroundColor, textDecorationLine } = getComputedStyle(element);
      return [outline, boxShadow, borderColor, backgroundColor, textDecorationLine].join("|");
    };
    const aspect = (element: Element) => [element, element.parentElement!, element.closest("label") ?? element].map(look).join("||");
    const groups = new Set<string>();
    const all = [...place.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [contenteditable=true], [tabindex]")].filter((element) => {
      // Dans l'éditeur d'un article, la touche Tab sort du texte : les flèches mènent à ses blocs, et un autre test les suit.
      if ((element.tabIndex < 0 && !element.isContentEditable) || element.matches(":disabled, [inert] *, .ProseMirror *") || !element.checkVisibility({ visibilityProperty: true })) {
        return false;
      }
      // Un groupe de choix ne prend le curseur qu'une fois : les flèches font le reste.
      const group = element instanceof HTMLInputElement && element.type === "radio" ? element.name : "";
      const isNew = !groups.has(group);
      groups.add(group);
      return !group || isNew;
    });
    const start = Object.assign(document.createElement("i"), { tabIndex: 0 });
    start.dataset.start = "";
    place.prepend(start);
    start.focus();
    Object.assign(window, { walk: { all, before: all.map(aspect), reached: new Set<HTMLElement>(), aspect } });
    // En remontant, le curseur passe aussi par les champs rangés dans le texte d'un article.
    return all.length + place.querySelectorAll(".ProseMirror :is(button, input, select, textarea)").length;
  });
  const problems = [...(await walkByKeyboard(page, "Tab", count)), ...(await walkByKeyboard(page, "Shift+Tab", count))];
  await page.evaluate(() => document.querySelector("[data-start]")!.remove());
  return [...new Set(problems)];
}

async function walkByKeyboard(page: Page, key: "Tab" | "Shift+Tab", count: number): Promise<string[]> {
  if (key === "Shift+Tab") {
    await page.evaluate(() => {
      const { walk } = window as unknown as { walk: { reached: Set<HTMLElement>; last?: Element } };
      walk.reached.clear();
      delete walk.last;
      const start = document.querySelector<HTMLElement>("[data-start]")!;
      start.parentElement!.append(start);
      start.focus();
    });
  }
  const problems: string[] = [];
  for (let i = 0; i < count + 10; i++) {
    await page.keyboard.press(key);
    const step = await page.evaluate(async () => {
      // L'éditeur retrouve la sélection de son texte 20 ms après avoir reçu le curseur. Aucune main n'appuie deux fois en moins de temps.
      if ((document.activeElement as HTMLElement).isContentEditable) {
        await new Promise((done) => setTimeout(done, 30));
      }
      const { walk } = window as unknown as { walk: { all: HTMLElement[]; before: string[]; reached: Set<HTMLElement>; aspect: (element: Element) => string; last?: Element } };
      const { all, before, reached, aspect, last } = walk;
      const active = document.activeElement as HTMLElement;
      const name = `${active.tagName}.${active.className} ${(active.getAttribute("aria-label") ?? active.textContent ?? "").trim().slice(0, 30)}`;
      // Après le dernier élément, le curseur quitte la page. Firefox garde alors en mémoire celui qu'il vient de quitter.
      if (active === document.body || "start" in active.dataset || active === last) {
        return { end: true, problems: [] };
      }
      walk.last = active;
      const twin = active instanceof HTMLInputElement && active.type === "radio" ? all.find((one) => (one as HTMLInputElement).name === active.name) : active;
      if (reached.has(twin!)) {
        return { end: false, problems: [`le curseur revient sur ${name}`] };
      }
      reached.add(twin!);
      const problems: string[] = [];
      const place = all.indexOf(active);
      // Un long texte montre déjà son trait d'écriture.
      if (place >= 0 && !active.isContentEditable && before[place] === aspect(active)) {
        problems.push(`rien ne montre le curseur sur ${name}`);
      }
      const isSeen = () => {
        const box = active.getBoundingClientRect();
        const [left, top] = [Math.max(box.left, 0), Math.max(box.top, 0)];
        const [width, height] = [Math.min(box.right, innerWidth) - left, Math.min(box.bottom, innerHeight) - top];
        return [0.5, 0.1, 0.9].some((x) =>
          [0.5, 0.1, 0.9].some((y) => {
            const found = document.elementFromPoint(left + width * x, top + height * y);
            return found && (active.contains(found) || (found.contains(active) && found.matches("label, a, button")) || active.closest("label")?.contains(found));
          }),
        );
      };
      // Safari fait défiler la page un instant après avoir déplacé le curseur.
      for (let wait = 0; wait < 30 && !isSeen(); wait++) {
        await new Promise((done) => setTimeout(done, 100));
      }
      if (!isSeen()) {
        problems.push(`${name} est caché`);
      }
      return { end: false, problems };
    });
    problems.push(...step.problems);
    if (step.end) {
      break;
    }
  }
  const missed = await page.evaluate((isDown) => {
    const { all, reached } = (window as unknown as { walk: { all: HTMLElement[]; reached: Set<HTMLElement> } }).walk;
    // Les boutons d'une ligne ne paraissent qu'une fois la ligne atteinte. En remontant, il suffit donc d'arriver en haut.
    return (isDown ? all : all.slice(0, 1)).filter((element) => !reached.has(element)).map((element) => `${element.tagName}.${element.className} ${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 30)} n'est jamais atteint`);
  }, key === "Tab");
  return [...problems, ...missed].map((problem) => (key === "Tab" ? problem : `en remontant : ${problem}`));
}

/** Les mots qui ne trompent pas. Ceux qui existent dans les deux langues, comme « page » ou « contact », n'y sont pas. */
const signs = {
  fr: /\b(le|la|les|des|du|une|est|et|pour|dans|avec|sur|que|qui|votre|vos|vous|mes|mon|nous|pas|aux|ce|cette|voir|lire|retour|projets?|accueil|envoyer|suivant|depuis)\b|[àâçèéêëîïôûùœ]/iu,
  en: /\b(the|and|of|with|your|you|is|are|this|from|my|about|read|more|back|home|see|send|next|since|projects?)\b/iu,
};

/** Les textes restés dans l'autre langue (Q-01), qu'ils se voient, se lisent à voix haute ou s'affichent dans Google. */
export async function inOtherLanguage(page: Page, names: string[]): Promise<string[]> {
  const { language, texts } = await page.evaluate(() => {
    const language = document.documentElement.lang;
    // Un texte emprunté à l'autre langue le dit avec « lang » : un lecteur d'écran change alors de voix.
    const isHere = (element: Element | null) => (element?.closest("[lang]")?.getAttribute("lang") ?? language) === language && !element?.closest("script, style, code, pre, math, noscript");
    const texts: string[] = [document.title, ...[...document.querySelectorAll("meta[name=description], meta[property^='og:'], meta[name^='twitter:']")].map((meta) => meta.getAttribute("content")!).filter((text) => !/^https?:/.test(text))];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (isHere(walker.currentNode.parentElement)) {
        texts.push(walker.currentNode.textContent!.trim());
      }
    }
    for (const element of document.body.querySelectorAll("*")) {
      if (isHere(element)) {
        // Un petit script affiche plus tard les phrases rangées dans « data- ».
        texts.push(...[...element.attributes].filter(({ name, value }) => /^(aria-(label|description|roledescription|valuetext)|alt|title|placeholder|data-.+)$/.test(name) && !/^[/#{[]|^https?:/.test(value)).map(({ value }) => value));
      }
    }
    return { language: language as "fr" | "en", texts: [...new Set(texts)].filter(Boolean) };
  });
  const other = signs[language === "fr" ? "en" : "fr"];
  return texts.filter((text) => other.test(names.reduce((rest, name) => rest.replaceAll(name, ""), text)));
}

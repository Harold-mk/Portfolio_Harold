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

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

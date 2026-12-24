import { expect, test } from "@playwright/test";
import { pages } from "./pages.ts";

for (const [locale, expected] of [
  ["fr-FR", "fr"],
  ["en-US", "en"],
  ["de-DE", "en"],
] as const) {
  test.describe(`navigateur en ${locale}`, () => {
    test.use({ locale });

    test(`R-01 : la première visite mène à /${expected}`, async ({ page }) => {
      await page.goto("/");
      await page.waitForURL(`**/${expected}`);
      await expect(page.locator("html")).toHaveAttribute("lang", expected);
    });
  });

  test.describe(`navigateur en ${locale}, sans JavaScript`, () => {
    test.use({ locale, javaScriptEnabled: false });

    test(`R-01 : la première visite mène quand même à /${expected}`, async ({ page }) => {
      await page.goto("/");
      await page.waitForURL(`**/${expected}`);
    });
  });
}

for (const { name, fr, en } of pages) {
  test(`U-02, V-01 : sur ${name}, le bouton change la langue et garde la page`, async ({ page }) => {
    await page.goto(fr);
    await page.getByRole("link", { name: "English version" }).click();
    await page.waitForURL(`**${en}`);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.getByRole("link", { name: "version française" }).click();
    await page.waitForURL(`**${fr}`);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  });
}

test("U-02 : la langue choisie est gardée à la visite suivante, sans cookie", async ({ page, context }) => {
  await page.goto("/fr");
  await page.getByRole("link", { name: "English version" }).click();
  await page.waitForURL("**/en");

  await page.goto("/");
  await page.waitForURL("**/en");
  expect(await context.cookies()).toEqual([]);
});

test("U-02 : un lien partagé garde sa langue, même après un autre choix", async ({ page }) => {
  await page.goto("/fr");
  await page.getByRole("link", { name: "English version" }).click();
  await page.waitForURL("**/en");

  await page.goto("/fr/contact");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  expect(new URL(page.url()).pathname).toBe("/fr/contact");
});

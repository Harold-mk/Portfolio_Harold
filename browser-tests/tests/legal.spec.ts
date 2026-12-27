import { expect, test } from "@playwright/test";

const policy = "/fr/politique-de-confidentialite";
const pages = [
  { address: "/fr/mentions-legales", summary: "Sur cette page" },
  { address: "/en/legal-notice", summary: "On this page" },
  { address: policy, summary: "Sur cette page" },
  { address: "/en/privacy-policy", summary: "On this page" },
];

test("L-01, L-02 : le sommaire d'une page légale suit la lecture et mène à chaque partie", async ({ page }) => {
  for (const { address, summary } of pages) {
    await page.goto(address);
    const links = page.getByRole("navigation", { name: summary }).getByRole("link");
    await expect(links).toHaveCount(5);
    await expect(links.first()).toHaveAttribute("aria-current", "true");
    await links.nth(2).click();
    const title = page.getByRole("heading", { level: 2, name: (await links.nth(2).textContent())! });
    await expect(title).toBeInViewport();
  }
});

test("L-01 : les mentions légales disent que le code se lit, et ne se réutilise pas sans accord", async ({ page }) => {
  await page.goto("/fr/mentions-legales");
  await expect(page.getByText("Vous pouvez le lire, mais toute réutilisation demande mon accord.")).toBeVisible();
  await page.goto("/en/legal-notice");
  await expect(page.getByText("You may read it, but any reuse requires my permission.")).toBeVisible();
});

test("Q-03 : sur un téléphone, le sommaire est replié, puis s'ouvre et se referme", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(policy);
  const link = page.locator("[data-summary]").getByRole("link", { name: "Vos droits" });
  await expect(link).toBeHidden();
  await page.locator("[data-summary] summary").click();
  await link.click();
  await expect(link).toBeHidden();
  await expect(page.getByRole("heading", { level: 2, name: "Vos droits" })).toBeInViewport();
  await context.close();
});

test("R-25 : le refus d'être compté reste dans le navigateur, sans cookie, et se reprend", async ({ page, context, browserName }) => {
  await page.goto(policy);
  const visits = page.locator("[data-visits]");
  const refuse = visits.getByRole("button", { name: "Ne pas compter mes visites" });
  const accept = visits.getByRole("button", { name: "Compter de nouveau" });
  await expect(visits.getByRole("status")).toBeEmpty();

  // Au clavier : le bouton garde sa place, donc le clavier aussi.
  await refuse.focus();
  await page.keyboard.press("Enter");
  await expect(visits.getByRole("status")).toHaveText("Vos visites ne sont plus comptées dans ce navigateur.");
  await expect(accept).toBeFocused();
  expect((await accept.boundingBox())!.height, "zone tactile").toBeGreaterThanOrEqual(44);

  await page.goto("/en/privacy-policy");
  await expect(visits.getByRole("status")).toHaveText("Your visits are no longer counted in this browser.");
  await visits.getByRole("button", { name: "Count them again" }).click();
  await expect(visits.getByRole("status")).toBeEmpty();
  await page.reload();
  await expect(visits.getByRole("button", { name: "Don’t count my visits" })).toBeVisible();
  expect(await context.cookies(), browserName).toEqual([]);
});

test("R-25 : sans JavaScript, aucune visite n'est comptée, donc aucun bouton n'est montré", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(policy);
  await expect(page.getByRole("heading", { level: 2, name: "Mesure d’audience" })).toBeVisible();
  await expect(page.locator("[data-visits]")).toBeHidden();
  await context.close();
});

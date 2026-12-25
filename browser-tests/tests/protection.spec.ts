import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { type Page, expect, test } from "@playwright/test";
import { admin, phone, pretend, screens } from "./admin.ts";

const site = process.env.SITE_URL ?? "http://localhost:8080";
const addresses = { "le site public": `${site}/fr`, "l'administration": `${admin}/connexion` };

/** Note ce que le navigateur refuse de charger ou d'exécuter. */
async function watchRefusals(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const refused: string[] = [];
    Object.assign(window, { refused });
    document.addEventListener("securitypolicyviolation", (event) => refused.push(`${event.effectiveDirective} ${event.blockedURI}`));
  });
  return () => page.evaluate(() => (window as unknown as { refused: string[] }).refused);
}

for (const [name, address] of Object.entries(addresses)) {
  test(`SEC-10 : sur ${name}, un script étranger ou écrit dans la page ne s'exécute pas`, async ({ page }) => {
    let asked = false;
    await page.route("https://etranger.example/**", (route) => {
      asked = true;
      return route.fulfill({ contentType: "text/javascript", body: "window.trapped = true" });
    });
    const refusals = await watchRefusals(page);
    await page.goto(address);
    await page.waitForLoadState("networkidle");
    expect(await refusals(), "Le site ne demande rien que ses propres règles refusent").toEqual([]);

    await page.evaluate(() => {
      const foreign = document.createElement("script");
      foreign.src = "https://etranger.example/piege.js";
      const written = document.createElement("script");
      written.textContent = "window.trapped = true";
      const image = document.createElement("div");
      image.innerHTML = '<img src="/absente.png" onerror="window.trapped = true">';
      document.body.append(foreign, written, image);
    });
    await expect.poll(async () => (await refusals()).length).toBeGreaterThanOrEqual(3);
    expect(await page.evaluate(() => "trapped" in window)).toBe(false);
    expect(asked).toBe(false);
  });
}

test("SEC-10 : un autre site n'affiche ni le site public, ni l'administration dans un cadre", async ({ page }) => {
  const frames = ["/autorisee", ...Object.values(addresses)].map((address) => `<iframe src="${address}"></iframe>`).join("");
  const otherSite = createServer((request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(request.url === "/autorisee" ? "<h1>Page sans protection</h1>" : `<!doctype html><title>Autre site</title>${frames}`);
  });
  await new Promise<void>((ready) => otherSite.listen(0, "127.0.0.1", ready));
  try {
    await page.goto(`http://127.0.0.1:${(otherSite.address() as AddressInfo).port}/`);
    const titleOf = (index: number) => page.locator("iframe").nth(index).contentFrame().locator("h1").first();
    // La page sans protection s'affiche : le test verrait donc les deux autres.
    await expect(titleOf(0)).toBeVisible();
    // Firefox ne laisse pas regarder dans un cadre bloqué : l'absence de réponse vaut un refus.
    const readTitle = (index: number) =>
      titleOf(index)
        .textContent({ timeout: 2000 })
        .catch(() => "bloqué");
    expect(await Promise.all([readTitle(0), readTitle(1), readTitle(2)])).toEqual(["Page sans protection", "bloqué", "bloqué"]);
  } finally {
    otherSite.close();
  }
});

test("SEC-08 : un texte piégé reste du texte dans chaque champ et dans chaque réponse", async ({ page }) => {
  const trap = '"><img src=x onerror="window.trapped=true"><script>window.trapped=true</script>';
  const refusals = await watchRefusals(page);
  await page.goto(`${admin}/connexion`);
  await page.getByLabel("E-mail").fill(trap);
  await page.getByLabel("Mot de passe", { exact: true }).fill(trap);
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("alert")).toBeVisible();

  await pretend(
    page,
    { step: "ACCESS_LINK", closing: null, inactiveIn: null, endsIn: null },
    {
      "/api/setup/password": { ...phone, key: trap },
      "/api/setup/phone": { codes: [trap] },
    },
  );
  await page.goto(`${admin}/acces`);
  await page.getByLabel("E-mail").fill(trap);
  await page.getByLabel("Nouveau mot de passe").fill(trap);
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.locator("[data-copy]")).toHaveText(trap);
  await page.getByLabel("Six chiffres").fill("123456");
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.locator(".ad-codes li")).toHaveText(trap);

  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(await page.evaluate(() => "trapped" in window)).toBe(false);
  expect(await refusals()).toEqual([]);
});

test("A-01 : l'adresse publique ne montre aucun écran de l'administration", async ({ page }) => {
  for (const path of ["/connexion", "/acces", "/articles", "/reglages", "/api/session"]) {
    expect((await page.goto(site + path))!.status(), path).toBe(404);
  }
  const answer = await page.goto(`${admin}/connexion`);
  expect(answer!.headers()["x-robots-tag"]).toContain("noindex");
});

test("SEC-06 : la fin du lien quitte la barre d'adresse et l'historique", async ({ page }) => {
  await screens["lien-expire"]!(page);
  expect(page.url()).not.toContain("ancien");
  await page.goBack();
  expect(page.url()).not.toContain("ancien");
});

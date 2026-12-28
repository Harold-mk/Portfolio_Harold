import { type Page, chromium, expect, test } from "@playwright/test";
import lighthouse from "lighthouse";
import { admin, signInForReal, withAccount } from "./admin.ts";
import { fillBlog, written } from "./blog.ts";
import { languages, pages } from "./pages.ts";
import { emptySite, fillSite } from "./portfolio.ts";

const LIMIT = 2000;
const PORT = 9333;

/** Le temps, en millisecondes, pour afficher le contenu principal sur un téléphone moyen et un réseau lent : la valeur du milieu de trois mesures. */
async function mainContent(address: string, isAvatarExpected: boolean): Promise<number> {
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const result = await lighthouse(address, { port: PORT, onlyCategories: ["performance"], logLevel: "error" });
    times.push(result!.lhr.audits["largest-contentful-paint"]!.numericValue!);
    // V-02 : la mesure de l'accueil compte bien les gestes de l'avatar.
    expect(JSON.stringify(result!.lhr.audits["network-requests"]!.details).includes("/gestures-small/")).toBe(isAvatarExpected);
  }
  return Math.round(times.sort((a, b) => a - b)[1]!);
}

/** Une image inventée, aussi chargée que la capture d'écran d'une vraie application : du texte, des courbes et des aplats. */
async function busyPicture(page: Page): Promise<Buffer> {
  const encoded = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1600, height: 1000 });
    const context = canvas.getContext("2d")!;
    // Toujours la même suite de nombres : une mesure se compare à la précédente.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    context.fillStyle = "#f6f7fb";
    context.fillRect(0, 0, 1600, 1000);
    for (let i = 0; i < 78; i++) {
      context.fillStyle = `hsl(${random() * 360} 45% ${30 + random() * 50}%)`;
      if (i % 3) {
        context.font = `${14 + random() * 14}px sans-serif`;
        context.fillText("Une ligne inventée pour les essais", random() * 1500, random() * 1000);
      } else {
        context.beginPath();
        context.moveTo(random() * 1600, random() * 1000);
        context.bezierCurveTo(random() * 1600, random() * 1000, random() * 1600, random() * 1000, random() * 1600, random() * 1000);
        context.lineWidth = 3;
        context.strokeStyle = context.fillStyle;
        context.stroke();
      }
    }
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(encoded, "base64");
}

// Ce test tourne seul, après tous les autres : ils fausseraient ses mesures.
test("Q-02, V-03 : le contenu principal de chaque page, en français et en anglais, s'affiche en moins de 2 secondes sur un téléphone", async ({ page }) => {
  test.setTimeout(840_000);
  await withAccount(async () => {
    await signInForReal(page);
    const picture = await busyPicture(page);
    const [project] = await fillSite(page, picture);
    // Le premier article a des formules, un graphique et cinq images.
    const [article] = await fillBlog(page, written.length, picture);
    const site = admin.replace("admin.", "");
    await page.goto(`${site}/fr/realisations`);
    // Une image trop légère cacherait un ralentissement.
    const sources = await page.locator("[data-cards] img").first().getAttribute("srcset");
    const usual = /\S+-720\.webp/.exec(sources!)![0];
    expect((await (await page.request.get(site + usual)).body()).length).toBeGreaterThan(45_000);
    const browser = await chromium.launch({ args: [`--remote-debugging-port=${PORT}`] });
    const times: Record<string, number> = {};
    const online = pages.filter(({ name }) => name !== "composants");
    const own = { fr: [project!.french, article!.addresses.french], en: [project!.english, article!.addresses.english] };
    for (const path of languages.flatMap((language) => [...online.map((one) => one[language]), ...own[language]])) {
      times[path] = await mainContent(site + path, path === "/fr" || path === "/en");
    }
    await browser.close();
    await page.goto(admin);
    await emptySite(page);
    console.log("Contenu principal, en millisecondes :", times);
    for (const [path, time] of Object.entries(times)) {
      expect.soft(time, path).toBeLessThan(LIMIT);
    }
  });
});

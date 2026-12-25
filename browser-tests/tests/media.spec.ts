import { type Page, expect, test } from "@playwright/test";
import { Refused, images, openMedia, openSection, signInForReal, withAccount } from "./admin.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

const tile = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const box = (page: Page) => page.getByRole("dialog");
const file = (name: string) => ({ name, mimeType: "image/png", buffer: Buffer.from("image") });
const added = (name: string) => ({ ...images[3]!, id: `00000000-0000-4000-8000-0000000000${name.length}`, name, french: "", inEnglish: "" });

/** Un fichier lâché sur la page, comme depuis le bureau. */
async function drag(page: Page, step: "dragenter" | "dragleave" | "drop", ...names: string[]): Promise<boolean> {
  return page.evaluate(
    ([type, all]) => {
      const dataTransfer = new DataTransfer();
      all.forEach((name) => dataTransfer.items.add(new File(["image"], name, { type: "image/png" })));
      return document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    },
    [step, names] as const,
  );
}

test("A-05 : trois filtres rangent les images, et un point bleu signale une description à écrire", async ({ page }) => {
  await openMedia(page);
  const grid = page.locator(".ad-images > li");
  await expect(grid).toHaveCount(6);
  await expect(page.locator(".ad-images .ad-point")).toHaveCount(2);
  await tile(page, "Sans description").click();
  await expect(tile(page, "Sans description")).toHaveAttribute("aria-pressed", "true");
  await expect(grid.getByRole("button")).toHaveText(["", ""]);
  await expect(tile(page, "schema-donnees.webp, description à écrire")).toBeVisible();
  await tile(page, "Inutilisées").click();
  await expect(tile(page, "atelier.jpg")).toBeVisible();
  await expect(grid).toHaveCount(2);
});

test("A-05, U-11 : une image refusée n'arrête pas les autres, et un envoi peut s'annuler", async ({ page }) => {
  let finish = () => {};
  const server = await openMedia(page, {
    "POST /api/images": async ({ name }) => {
      if (name === "piege.jpg") {
        return new Refused({ problem: "NOT_AN_IMAGE" });
      }
      if (name === "lente.png") {
        await new Promise<void>((resolve) => (finish = resolve));
      }
      return added(name as string);
    },
  });
  await page.locator("input[type=file]").setInputFiles(["lente.png", "annulee.png", "piege.jpg", "bonne.png"].map(file));
  await expect(page.getByRole("progressbar")).toHaveCount(4);
  await page.getByRole("button", { name: "Annuler l’envoi de annulee.png" }).click();
  await expect(page.getByRole("progressbar")).toHaveCount(3);
  await expect.poll(() => server.sent.filter((path) => path === "/api/images").length).toBe(2);
  finish();
  await expect(tile(page, "lente.png, description à écrire")).toBeVisible();
  await expect(tile(page, "bonne.png, description à écrire")).toBeVisible();
  await expect(tile(page, "annulee.png, description à écrire")).toBeHidden();
  await expect(page.getByRole("alert")).toContainText("Un fichier refusé");
  await expect(page.getByRole("alert")).toContainText("Ce n’est pas une image, malgré son nom.");
  await page.getByRole("button", { name: "Effacer" }).click();
  await expect(page.getByRole("alert")).toBeHidden();
});

test("A-05 : les images se déposent sur la page, et le navigateur ne les ouvre jamais à sa place", async ({ page }) => {
  await openMedia(page, { "POST /api/images": ({ name }) => added(name as string) });
  const target = page.getByText("Déposez vos images ici");
  await drag(page, "dragenter", "deposee.png");
  await expect(target).toBeVisible();
  await drag(page, "dragleave", "deposee.png");
  await expect(target).toBeHidden();
  await drag(page, "dragenter", "deposee.png");
  expect(await drag(page, "drop", "deposee.png")).toBe(false);
  await expect(target).toBeHidden();
  await expect(tile(page, "deposee.png, description à écrire")).toBeVisible();
});

test("U-11 : la description s'enregistre dans les deux langues, et une image utilisée ne se supprime pas", async ({ page }) => {
  const image = images[5]!;
  let typed: Record<string, unknown> = {};
  await openMedia(page, {
    [`/api/images/${image.id}/description`]: (body) => {
      typed = body;
      return { ...image, french: body.french, inEnglish: body.english };
    },
    [`/api/images/${images[3]!.id}/delete`]: new Refused({ problem: "USED", uses: ["Carnet d’essai"] }),
  });
  await tile(page, `${image.name}, description à écrire`).click();
  await expect(box(page).getByLabel("Ce que montre l’image")).toBeFocused();
  await page.keyboard.type("Un <b>tableau</b> de mesures.");
  await box(page).getByLabel("In English").fill("A table of measures.");
  await box(page).getByRole("button", { name: "Enregistrer" }).click();
  await expect(box(page)).toBeHidden();
  expect(typed).toEqual({ french: "Un <b>tableau</b> de mesures.", english: "A table of measures." });
  await tile(page, image.name as string).click();
  await expect(box(page).getByRole("img")).toHaveAttribute("alt", "Un <b>tableau</b> de mesures.");
  await page.keyboard.press("Escape");

  // Un projet l'a prise entre-temps, depuis un autre appareil.
  await tile(page, "atelier.jpg").click();
  await box(page).getByRole("button", { name: "Supprimer" }).click();
  await expect(box(page)).toHaveAccessibleName(/^Supprimer cette image/);
  await expect(box(page).getByRole("button", { name: "Annuler" })).toBeFocused();
  await box(page).getByRole("button", { name: "Supprimer" }).click();
  await expect(box(page)).toHaveAccessibleName("Cette image est utilisée");
});

test("A-05, SEC-16 : avec le vrai serveur, une image et un CV s'ajoutent, se remplacent et se suppriment", async ({ page }) => {
  test.setTimeout(150_000);
  await withAccount(async () => {
    await signInForReal(page);
    await openSection(page, "Médias");
    const screenshot = await page.screenshot();
    const name = `ecran-${Date.now()}.png`;
    const send = (content: Buffer, as: string, type = "image/png") =>
      page.locator("input[type=file]").setInputFiles({ name: as, mimeType: type, buffer: content });
    await send(screenshot, name);
    await tile(page, `${name}, description à écrire`).click();
    await expect.poll(() => box(page).locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(300);
    await box(page).getByLabel("Ce que montre l’image").fill("La page Médias.");
    await box(page).getByLabel("In English").fill("The media page.");
    await box(page).getByRole("button", { name: "Enregistrer" }).click();
    await tile(page, name).click();
    await box(page).getByRole("button", { name: "Remplacer" }).click();
    await box(page).locator("input[type=file]").setInputFiles({ name: "autre.png", mimeType: "image/png", buffer: screenshot });
    await expect(page.getByText("Image remplacée.")).toBeVisible();
    await expect(box(page).getByLabel("Ce que montre l’image")).toHaveValue("La page Médias.");
    await box(page).getByRole("button", { name: "Supprimer" }).click();
    await box(page).getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Image supprimée.")).toBeVisible();
    await expect(tile(page, "autre.png")).toBeHidden();

    await openSection(page, "Réglages");
    await page.getByRole("button", { name: /^CV/ }).click();
    await send(pdf(), "cv-essai.pdf", "application/pdf");
    await expect(box(page)).toContainText("cv-essai.pdf");
    await expect(page.getByText("Le CV est à jour.")).toBeVisible();
    await send(pdf("/OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >>"), "piege.pdf", "application/pdf");
    await expect(box(page).getByRole("alert")).toContainText("il contient un script");
    await box(page).getByRole("button", { name: "Fermer" }).click();
    await expect(page.getByRole("button", { name: "CV cv-essai.pdf" })).toBeVisible();
  });
});

/** Un CV d'essai d'une page vide. */
function pdf(extra = ""): Buffer {
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${extra} >>`,
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>",
  ];
  let text = "%PDF-1.7\n";
  const places = objects.map((content, i) => {
    const place = text.length;
    text += `${i + 1} 0 obj\n${content}\nendobj\n`;
    return place;
  });
  const start = text.length;
  text += `xref\n0 4\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${text}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`, "latin1");
}

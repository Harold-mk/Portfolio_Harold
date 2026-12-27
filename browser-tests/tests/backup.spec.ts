import { expect, test } from "@playwright/test";
import { backup, openBox, openSettings, pretend, signedIn } from "./admin.ts";

// U-15 : ce que Réglages dit des copies. tools/backup/ essaie les copies elles-mêmes.
const states = [
  { name: "de la nuit", backup, line: "Aujourd’hui à 3 h 31", text: "La dernière copie date d’aujourd’hui à 3 h 31 et pèse 12 Mo. Elle contient les textes, les messages, les images, le CV et les visites." },
  { name: "de la veille", backup: { ...backup, finishedAt: new Date(2026, 11, 24, 23, 5).toISOString(), weight: 480_000 }, line: "Hier à 23 h 05", text: "La dernière copie date d’hier à 23 h 05 et pèse 480 Ko." },
  { name: "manquée", backup: { ...backup, finishedAt: new Date(2026, 11, 1, 3, 31).toISOString(), missed: true }, line: "Manquée", text: "Aucune copie n’a réussi depuis le 1er décembre à 3 h 31. Le site fonctionne. Un e-mail vous prévient chaque jour jusqu’à la prochaine copie." },
  { name: "encore à faire", backup: { finishedAt: null, weight: 0, missed: false }, line: "À faire", text: "Aucune copie n’est encore faite. La première part dès que votre clé est créée." },
  { name: "jamais faite", backup: { finishedAt: null, weight: 0, missed: true }, line: "Manquée", text: "Aucune copie n’a encore réussi. Le site fonctionne." },
];

for (const { name, backup, line, text } of states) {
  test(`U-15 : Réglages montre une copie ${name}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 25, 14, 30));
    await pretend(page, signedIn, { "/api/backup": backup });
    await openSettings(page);
    await expect(page.getByRole("button", { name: "Sauvegarde" })).toHaveText(new RegExp(`Sauvegarde\\s*${line.replaceAll(" ", "\\s")}`));
    await page.getByRole("button", { name: "Sauvegarde" }).press("Enter");
    const box = page.getByRole("dialog", { name: "Sauvegarde" });
    await expect(box).toContainText(text);
    await expect(box).toContainText("Une copie part chaque nuit. Chacune est gardée 30 jours, et ne s’ouvre qu’avec votre clé.");
    await box.getByRole("button", { name: "Fermer" }).press("Enter");
    await expect(box).toBeHidden();
    await expect(page.getByRole("button", { name: "Sauvegarde" })).toBeFocused();
  });
}

test("SEC-32 : Réglages ouvre « Visites » et « Sauvegarde » l'une après l'autre", async ({ page }) => {
  await openBox(page, "Visites");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sauvegarde" }).click();
  await expect(page.getByRole("dialog", { name: "Sauvegarde" })).toBeVisible();
});

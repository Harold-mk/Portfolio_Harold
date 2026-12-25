import { type Page, expect, test } from "@playwright/test";
import { admin, appCode, askForLink, withAccount } from "./admin.ts";

// Le vrai serveur, sa vraie base et la vraie commande. Un seul compte existe : un seul parcours à la fois.
test.describe.configure({ timeout: 150_000 });

const email = "harold@example.com";
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const title = (page: Page, name: string) => expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
const message = (page: Page, text: string | RegExp) => expect(page.getByRole("alert")).toHaveText(text);

async function signIn(page: Page, password: string): Promise<void> {
  await field(page, "E-mail").fill(email);
  await field(page, "Mot de passe").fill(password);
  await press(page, "Continuer");
}

async function readKey(page: Page): Promise<string> {
  return (await page.locator("[data-copy]").textContent())!;
}

test("A-01, A-02, SEC-05, SEC-06 : du lien du serveur à la déconnexion", async ({ page }) => {
  await withAccount(async () => {
    const password = `Trois pommes ${Date.now()} vertes`;
    const link = await askForLink();
    await page.goto(link);

    // Écran 1 : le mot de passe. Le lien ne reste pas dans la barre d'adresse.
    await title(page, "Mot de passe");
    expect(page.url()).toBe(`${admin}/acces`);
    await field(page, "E-mail").fill("harold");
    await field(page, "Nouveau mot de passe").fill(password);
    await press(page, "Continuer");
    await message(page, "Il manque une partie de l’e-mail.");
    await field(page, "E-mail").fill(email);
    await field(page, "Nouveau mot de passe").fill("quatorze signe");
    await press(page, "Continuer");
    await message(page, "Il faut 15 caractères au moins. Il en manque 1.");
    await field(page, "Nouveau mot de passe").fill("passwordpassword");
    await press(page, "Continuer");
    await message(page, /mots de passe volés/);
    await field(page, "Nouveau mot de passe").fill(password);
    await press(page, "Continuer");

    // Écran 2 : le téléphone.
    await title(page, "Authenticator");
    const key = await readKey(page);
    await field(page, "Six chiffres").fill("12345");
    await press(page, "Continuer");
    await message(page, "Le code compte six chiffres.");
    const linkingCode = appCode(key);
    await field(page, "Six chiffres").fill(linkingCode);
    await press(page, "Continuer");

    // Écran 3 : les codes de secours.
    await title(page, "Codes de secours");
    const backupCodes = await page.locator(".ad-codes li").allTextContents();
    expect(new Set(backupCodes).size).toBe(10);
    await press(page, "Je les ai gardés");

    // La connexion. Le code qui a relié le téléphone ne sert plus.
    await title(page, "Connexion");
    await expect(page.getByText("Vos accès sont prêts. Connectez-vous pour les essayer.")).toBeVisible();
    await signIn(page, "Un autre mot de passe");
    await message(page, "L’e-mail ou le mot de passe est faux. Il reste 4 essais.");
    await signIn(page, password);
    await title(page, "Code à six chiffres");
    await field(page, "Dans l’application Authenticator").fill(linkingCode);
    await press(page, "Entrer");
    await message(page, "Ce code a déjà servi. Attendez le suivant. Il reste 3 essais.");
    await field(page, "Dans l’application Authenticator").fill(appCode(key, 1));
    await press(page, "Entrer");

    // Le cadre : sept rubriques, puis Réglages.
    await title(page, "Articles");
    for (const name of ["Projets", "Profil", "Pages", "Médias", "Messages", "Réglages"]) {
      await page.getByRole("link", { name }).click();
      await title(page, name);
      await expect(page).toHaveTitle(`${name} – Administration`);
    }
    await page.reload();
    await title(page, "Réglages");

    // De nouveaux codes de secours annulent les anciens.
    const box = page.getByRole("dialog");
    const confirm = async (secret: string, code: string) => {
      await field(page, "Mot de passe").fill(secret);
      await press(page, "Code de secours");
      await field(page, "Un des codes de secours").fill(code);
      await press(page, "Confirmer");
    };
    await page.getByRole("button", { name: "Codes de secours 10 sur 10" }).click();
    await press(page, "Créer dix codes");
    await confirm(password, backupCodes[0]!);
    await expect(box).toHaveAccessibleName("Dix codes de secours");
    const newCodes = await page.locator(".ad-codes li").allTextContents();
    await press(page, "Je les ai gardés");
    await expect(box).toBeHidden();

    // Un nouveau mot de passe ferme la session.
    await page.getByRole("button", { name: "Mot de passe Changé" }).click();
    await confirm(password, backupCodes[1]!);
    await message(page, "Ce code ne correspond pas. Il reste 4 essais.");
    await field(page, "Un des codes de secours").fill(newCodes[0]!.toLowerCase().replace("-", ""));
    await press(page, "Confirmer");
    await expect(box).toHaveAccessibleName("Nouveau mot de passe");
    await box.getByLabel("Nouveau mot de passe").fill(`${password} et rouges`);
    await press(page, "Changer");
    await title(page, "Connexion");
    await expect(page.getByText("Mot de passe changé. Connectez-vous avec le nouveau.")).toBeVisible();

    // Un code de secours remplace le téléphone, une seule fois.
    await signIn(page, `${password} et rouges`);
    await press(page, "Utiliser un code de secours");
    await field(page, "Un des codes gardés hors du téléphone").fill(newCodes[0]!);
    await press(page, "Entrer");
    await message(page, /^Ce code (ne correspond pas|a déjà servi)/);
    await field(page, "Un des codes gardés hors du téléphone").fill(newCodes[1]!);
    await press(page, "Entrer");
    await title(page, "Articles");

    // Un autre téléphone remplace l'ancien.
    await page.getByRole("link", { name: "Réglages" }).click();
    await page.getByRole("button", { name: "Authenticator Relié" }).click();
    await confirm(`${password} et rouges`, newCodes[2]!);
    await expect(box).toHaveAccessibleName("Relier un autre téléphone");
    const newKey = await readKey(page);
    expect(newKey).not.toBe(key);
    await field(page, "Six chiffres").fill(appCode(newKey));
    await press(page, "Relier");
    await expect(page.getByRole("status").filter({ hasText: "Nouveau téléphone relié." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Codes de secours 7 sur 10" })).toBeVisible();

    // La déconnexion ferme vraiment la session : l'adresse d'une rubrique ramène à la connexion.
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await title(page, "Connexion");
    await page.goto(`${admin}/reglages`);
    await title(page, "Connexion");

    // SEC-03 : cinq essais faux ferment l'accès, même au bon mot de passe.
    for (let remaining = 4; remaining > 0; remaining--) {
      await signIn(page, "Un autre mot de passe");
      await message(page, `L’e-mail ou le mot de passe est faux. Il reste ${remaining} essai${remaining > 1 ? "s" : ""}.`);
    }
    await signIn(page, "Un autre mot de passe");
    await title(page, "Accès fermé");
    await press(page, "Revenir à la connexion");
    await signIn(page, `${password} et rouges`);
    await message(page, /^Cinq essais faux ont été faits\. L’accès rouvre à \d+\sh\s\d\d\.$/);

    // SEC-06 : le lien du début a déjà servi.
    await page.goto("about:blank");
    await page.goto(link);
    await title(page, "Lien expiré");
  });
});

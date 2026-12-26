import { type Page, expect, test } from "@playwright/test";
import { Refused, admin, call, domains, milestones, openBox, openProfile, project, screens, signInForReal, withAccount } from "./admin.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const box = (page: Page) => page.getByRole("dialog");

test("R-21 : les compétences sont rangées par domaine, et celles d'un projet en ligne se distinguent", async ({ page }) => {
  await screens.profil!(page);
  const groups = page.locator(".ad-groupe");
  await expect(groups).toHaveCount(3);
  await expect(groups.first().getByRole("button")).toHaveText(["Python, reliée à un projet", "SQL, reliée à un projet", "Statistiques", "Séries temporelles"]);
  await expect(groups.last()).toContainText("Vide, donc absent du site.");
});

test("A-03 : une compétence change de domaine, de place et de projets", async ({ page }) => {
  let sent = {};
  await openProfile(page, "Compétences", {
    [`/api/skills/${domains[0]!.skills[2]!.id}`]: (body) => {
      sent = body;
      return domains;
    },
  });
  await button(page, "Statistiques").click();
  await expect(field(page, "Place")).toHaveValue("2");
  // Un projet en brouillon n'est pas proposé.
  await expect(box(page).getByRole("checkbox")).toHaveCount(3);
  await field(page, "Domaine").selectOption("Logiciel");
  await expect(field(page, "Place").locator("option")).toHaveText(["1 sur 4", "2 sur 4", "3 sur 4", "4 sur 4"]);
  await expect(field(page, "Place")).toHaveValue("3");
  await field(page, "Place").selectOption("1 sur 4");
  await field(page, "English").fill("Statistics and tests");
  await field(page, "Prévision de trafic").check();
  await button(page, "Enregistrer").click();
  await expect(page.getByText("Le site est à jour.")).toBeVisible();
  await expect(box(page)).toBeHidden();
  // L'article déjà relié reste relié.
  const { article } = domains[0]!.skills[2]!;
  expect(article).toBeTruthy();
  expect(sent).toEqual({ domain: domains[1]!.id, name: { fr: "Statistiques", en: "Statistics and tests" }, place: 0, projects: [project.id], article });
});

test("R-06 : une compétence sans anglais est refusée, et son champ est montré", async ({ page }) => {
  await openProfile(page, "Compétences", { "/api/skills": new Refused({ problem: "INCOMPLETE", fields: [{ field: "name", language: "ENGLISH" }] }) });
  await button(page, "Ajouter").click();
  await expect(field(page, "Place")).toHaveValue("4");
  await field(page, "Français").fill("Clustering");
  await page.keyboard.press("Enter");
  await expect(box(page).getByRole("alert")).toHaveText("Il manque l’anglais.");
  await expect(field(page, "English")).toBeFocused();
  await page.keyboard.type("Clustering");
  await expect(box(page).getByRole("alert")).toBeHidden();
});

test("V-13 : supprimer une compétence demande une confirmation", async ({ page }) => {
  const path = `/api/skills/${domains[0]!.skills[1]!.id}/delete`;
  const { sent } = await openProfile(page, "Compétences", { [path]: null });
  await page.getByRole("button", { name: /^SQL/ }).click();
  await button(page, "Supprimer").click();
  await expect(box(page)).toContainText("Cette suppression est définitive.");
  await expect(button(page, "Annuler")).toBeFocused();
  await button(page, "Annuler").click();
  await expect(field(page, "Français")).toHaveValue("SQL");
  expect(sent).not.toContain(path);
  await button(page, "Supprimer").click();
  await button(page, "Supprimer").click();
  await expect(page.getByText("Compétence supprimée.")).toBeVisible();
  expect(sent).toContain(path);
});

test("A-03 : les expériences et les formations montrent leur période", async ({ page }) => {
  await screens.experiences!(page);
  const lines = page.locator(".ad-liste > li");
  await expect(lines.locator(".ad-ligne-quand")).toHaveText(["Dates à saisir", "Mai à août 2026", "Novembre 2025", "Décembre 2024 à janvier 2025"]);
  await expect(lines.nth(1)).toContainText("Stage, Atelier Nord, Lille");
  await expect(lines.nth(1)).not.toContainText("Brouillon");
  await expect(lines.nth(3)).toContainText("Brouillon");
  await button(page, "Formations").click();
  await expect(lines).toHaveCount(1);
  await expect(lines).toContainText("Depuis septembre 2026");
});

test("V-11 : publier montre le premier champ qui manque, dans sa langue", async ({ page }) => {
  const missing = [
    { field: "title", language: "ENGLISH" },
    { field: "description", language: "ENGLISH" },
  ];
  const bodies: Record<string, unknown>[] = [];
  await openProfile(page, "Expériences", {
    [`/api/milestones/${milestones[4]!.id}`]: (body) => {
      bodies.push(body);
      return body.online ? new Refused({ problem: "INCOMPLETE", fields: missing }) : milestones[4]!;
    },
  });
  await page.getByRole("button", { name: /Stage de découverte/ }).click();
  await button(page, "Publier").click();
  await expect(button(page, "English")).toHaveAttribute("aria-pressed", "true");
  await expect(field(page, "Intitulé")).toBeFocused();
  await expect(box(page).getByRole("alert")).toHaveText(["Il manque l’anglais.", "Il manque l’anglais."]);
  await page.keyboard.type("Discovery internship");
  await expect(box(page).getByRole("alert")).toHaveCount(1);
  // Le brouillon garde ce qui est écrit.
  await button(page, "Garder en brouillon").click();
  await expect(page.getByText("Gardé en brouillon.")).toBeVisible();
  expect(bodies.at(-1)).toMatchObject({ online: false, title: { fr: "Stage de découverte", en: "Discovery internship" }, start: "2024-12", end: "2025-01" });
});

test("A-03 : un hackathon n'a qu'un mois, et une fin avant le début est refusée", async ({ page }) => {
  await openProfile(page, "Expériences", { "/api/milestones": milestones, "POST /api/milestones": new Refused({ problem: "END_BEFORE_START" }) });
  await button(page, "Ajouter").click();
  await field(page, "Hackathon").check();
  await expect(field(page, "Mois")).toBeVisible();
  await expect(field(page, "Organisateur")).toBeVisible();
  await expect(field(page, "Fin")).toBeHidden();
  await field(page, "Stage").check();
  await field(page, "Début").selectOption("Mai");
  await field(page, "Fin").selectOption("Avril");
  await button(page, "Publier").click();
  await expect(box(page).getByRole("alert")).toHaveText("La fin est avant le début.");
  await expect(field(page, "Fin")).toBeFocused();
});

test("V-07 : une expérience quitte le site sans être perdue", async ({ page }) => {
  const path = `/api/milestones/${milestones[2]!.id}/withdraw`;
  const { sent } = await openProfile(page, "Expériences", { [path]: null });
  await page.getByRole("button", { name: /Stage en données/ }).click();
  await button(page, "Retirer du site").click();
  await expect(box(page)).toContainText("Elle redevient un brouillon. Rien n’est perdu.");
  await button(page, "Retirer").click();
  await expect(page.getByText("Elle n’est plus sur le site.")).toBeVisible();
  expect(sent).toContain(path);
  // Un brouillon n'est pas sur le site : il ne peut que se supprimer.
  await page.getByRole("button", { name: /Stage de découverte/ }).click();
  await expect(button(page, "Supprimer")).toBeVisible();
  await expect(button(page, "Retirer du site")).toBeHidden();
});

test("A-03 : un domaine qui contient des compétences ne se supprime pas", async ({ page }) => {
  let sent: { id: string | null; formula: string }[] = [];
  await openBox(page, "Domaines de compétences", {
    "POST /api/domains": (body) => {
      sent = body.domains as typeof sent;
      return domains;
    },
  });
  await button(page, "Supprimer Logiciel").click();
  await expect(box(page).getByRole("alert")).toHaveText("«\u00a0Logiciel\u00a0» contient encore 3 compétences. Déplacez-les d’abord.");
  await button(page, "Monter Logiciel").click();
  await button(page, "Supprimer Finance").click();
  await field(page, "Formule, ligne 1").fill("f(x) = y");
  await expect(box(page).getByRole("alert")).toBeHidden();
  await button(page, "Enregistrer").click();
  await expect(page.getByText("Le site est à jour.")).toBeVisible();
  expect(sent.map(({ id, formula }) => [id, formula])).toEqual([
    [domains[1]!.id, "f(x) = y"],
    [domains[0]!.id, "x̄ ± σ"],
  ]);
});

test("A-03, V-07 : le profil s'écrit sur le vrai serveur", async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await withAccount(async () => {
    await signInForReal(page);
    const name = `Domaine de ${browserName} ${Date.now()}`;
    const before = (await call<typeof domains>(page, "/api/domains")).body;
    await page.goto(`${admin}/reglages`);
    await page.getByRole("button", { name: "Domaines de compétences" }).click();
    await button(page, "Ligne").click();
    await box(page).getByPlaceholder("Français").last().fill(name);
    await box(page).getByPlaceholder("English").last().fill(`${name} in English`);
    await button(page, "Enregistrer").click();
    await expect(page.getByText("Le site est à jour.")).toBeVisible();

    await page.getByRole("link", { name: "Profil" }).click();
    await button(page, "Ajouter").click();
    await field(page, "Français").fill("Compétence d’essai");
    await field(page, "English").fill("Trial skill");
    await field(page, "Domaine").selectOption(name);
    await button(page, "Enregistrer").click();
    await button(page, "Compétence d’essai").click();
    await expect(field(page, "Domaine").locator("option:checked")).toHaveText(name);
    await button(page, "Supprimer").click();
    await button(page, "Supprimer").click();
    await expect(page.getByText("Vide, donc absent du site.").last()).toBeVisible();

    await button(page, "Formations").click();
    await button(page, "Ajouter").click();
    await field(page, "Diplôme ou année").fill(name);
    await button(page, "Publier").click();
    // Il manque d'abord l'anglais du même champ.
    await expect(field(page, "Diplôme ou année")).toBeFocused();
    await page.keyboard.type("A trial year");
    await field(page, "Spécialité").fill("Trials");
    await button(page, "Français").click();
    await field(page, "Spécialité").fill("Les essais");
    await field(page, "Établissement").fill("École d’essai");
    await field(page, "Début").selectOption("Mars");
    await box(page).getByLabel("Année", { exact: true }).first().fill("2020");
    await button(page, "Publier").click();
    const line = page.getByRole("button", { name: new RegExp(name) });
    await expect(line).toContainText("Depuis mars 2020");
    await expect(line).not.toContainText("Brouillon");
    await line.click();
    await button(page, "Supprimer").click();
    await button(page, "Supprimer").click();
    await expect(line).toBeHidden();
    expect((await call(page, "/api/domains", { domains: before })).status).toBe(200);
  });
});

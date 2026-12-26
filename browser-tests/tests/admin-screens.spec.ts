import { AxeBuilder } from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { Refused, admin, openSettings, pretend, screens, signedIn } from "./admin.ts";
import { modes } from "./pages.ts";

const sizes = { ordinateur: { width: 1440, height: 830 }, téléphone: { width: 360, height: 740 } };

test.use({ contextOptions: { reducedMotion: "reduce" } });

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

for (const [name, open] of Object.entries(screens)) {
  for (const [size, viewport] of Object.entries(sizes)) {
    test(`Q-04 : ${name}, ${size}, axe ne signale rien et rien ne dépasse`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize(viewport);
      await open(page);
      for (const colorScheme of modes) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
          // Les tailles sont les mêmes dans les deux modes. Les comparer une fois suffit : c'est de loin la règle la plus longue.
          .disableRules(colorScheme === "dark" ? ["target-size"] : [])
          .analyze();
        expect(violations.map(({ id, nodes }) => `${colorScheme}, ${id} : ${nodes.map((node) => node.target).join(" | ")}`)).toEqual([]);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const small = await page.locator("button:visible, a:visible, input:visible").evaluateAll((elements) =>
        elements
          // Un lien au milieu d'une phrase garde la hauteur de sa ligne.
          .filter((element) => !element.matches("[contenteditable=true] p a"))
          .map((element) => ({ text: element.textContent || element.id, box: element.getBoundingClientRect() }))
          .filter(({ box }) => box.height < 24)
          .map(({ text }) => text),
      );
      expect(small).toEqual([]);
    });
  }
}

test("Q-04 : une seule touche prolonge la session, deux minutes avant sa fermeture", async ({ page }) => {
  await page.clock.install();
  const server = await pretend(page, signedIn);
  await openSettings(page);
  await page.clock.runFor("27:50");
  await expect(page.getByRole("dialog")).toBeHidden();

  server.session = { ...signedIn, inactiveIn: 119 };
  await page.clock.runFor("00:15");
  await expect(page.getByRole("dialog")).toHaveAccessibleName(/Toujours là/);
  await expect(page.getByRole("dialog")).toContainText(/Sans réponse, votre session se ferme à \d+\sh\s\d\d\./);

  server.session = signedIn;
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(server.sent).toContain("/api/session/extend");
  await expect(page.getByText("Session prolongée.")).toBeVisible();
});

test("SEC-04 : sans réponse, la page de connexion dit pourquoi la session est fermée", async ({ page }) => {
  await page.clock.install();
  const server = await pretend(page, { ...signedIn, inactiveIn: 100 });
  await page.goto(`${admin}/connexion`);
  await expect(page.getByRole("dialog")).toBeVisible();
  server.session = { step: "SIGNED_OUT", closing: "INACTIVITY", inactiveIn: null, endsIn: null };
  await page.clock.runFor("01:45");
  await expect(page.getByText("Votre session s’est fermée après 30 minutes sans activité.")).toBeVisible();
  await expect(page).toHaveURL(`${admin}/connexion`);
});

test("Q-04 : l'avertissement n'efface pas les codes affichés une seule fois", async ({ page }) => {
  await page.clock.install();
  await screens["dix-codes"]!(page);
  const codes = page.locator(".ad-codes li");
  await expect(codes).toHaveCount(10);
  // Le dernier serveur simulé répond en premier.
  const server = await pretend(page, { ...signedIn, inactiveIn: 119 });
  await page.clock.runFor("28:05");
  await expect(page.getByRole("dialog")).toHaveAccessibleName(/Toujours là/);
  server.session = signedIn;
  await page.getByRole("button", { name: "Rester connecté" }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Dix codes de secours");
  await expect(codes).toHaveCount(10);
});

test("Q-04 : sans réseau, l'écran le dit et ne promet pas que la session est prolongée", async ({ page }) => {
  await page.clock.install();
  const server = await pretend(page, { ...signedIn, inactiveIn: 100 });
  await page.goto(`${admin}/connexion`);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.route(`${admin}/api/**`, (route) => route.abort());
  await page.getByRole("button", { name: "Rester connecté" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Le site ne répond pas. Vérifiez votre connexion, puis réessayez.");
  await expect(page.getByText("Session prolongée.")).toBeHidden();

  await page.unroute(`${admin}/api/**`);
  await pretend(page, signedIn);
  server.session = signedIn;
  await page.getByRole("button", { name: "Rester connecté" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Session prolongée.")).toBeVisible();
});

test("SEC-06 : un vieux lien ouvert pendant une session ne la ferme pas", async ({ page }) => {
  const server = await pretend(page, signedIn, { "/api/access-link": new Refused({ problem: "LINK_EXPIRED" }) });
  await page.goto(`${admin}/acces#ancien`);
  await expect(page.getByRole("heading", { name: "Lien expiré" })).toBeVisible();
  await page.getByRole("button", { name: "Revenir à la connexion" }).click();
  await expect(page.getByRole("heading", { name: "Articles" })).toBeVisible();
  expect(server.sent).not.toContain("/api/sign-out");
});

test("SEC-04 : travailler dans la page garde la session ouverte, sans demande à chaque touche", async ({ page }) => {
  await page.clock.install();
  const server = await pretend(page, signedIn);
  await openSettings(page);
  await page.keyboard.press("Shift");
  expect(server.sent).not.toContain("/api/session/extend");
  await page.clock.runFor("02:00");
  await page.keyboard.press("Shift");
  await page.keyboard.press("Shift");
  await expect.poll(() => server.sent.filter((path) => path === "/api/session/extend").length).toBe(1);
});

test("Q-04 : la connexion se fait au clavier", async ({ page, browserName }) => {
  const server = await pretend(
    page,
    { step: "SIGNED_OUT", closing: null, inactiveIn: null, endsIn: null },
    {
      "/api/sign-in/password": () => {
        server.session = { ...signedIn, step: "CODE" };
        return null;
      },
      "/api/sign-in/code": () => {
        server.session = signedIn;
        return null;
      },
    },
  );
  await page.goto(`${admin}/connexion`);
  await page.getByLabel("E-mail").focus();
  await page.keyboard.type("harold@example.com");
  await page.keyboard.press("Tab");
  await page.keyboard.type("un mot de passe assez long");
  // Safari ne s'arrête sur les boutons qu'avec Option + Tab, sauf réglage contraire.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Masquer le mot de passe" })).toBeFocused();
  await expect(page.getByLabel("Mot de passe", { exact: true })).toHaveAttribute("type", "text");
  await page.getByLabel("Mot de passe", { exact: true }).press("Enter");
  await expect(page.getByLabel("Dans l’application Authenticator")).toBeFocused();
  await page.keyboard.type("123456");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Articles" })).toBeVisible();
});

test("Q-04 : une boîte se ferme avec Échap et rend le focus à sa ligne", async ({ page }) => {
  await pretend(page, signedIn);
  await openSettings(page);
  const line = page.getByRole("button", { name: "Mot de passe Changé" });
  await line.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByLabel("Mot de passe", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(line).toBeFocused();
  await line.click();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("Q-04 : le menu du téléphone s'ouvre, se ferme avec Échap et mène au contenu", async ({ page }) => {
  await page.setViewportSize(sizes.téléphone);
  await screens.articles!(page);
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await menu.click();
  await expect(page.getByRole("link", { name: "Médias" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Médias" })).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole("link", { name: "Médias" }).click();
  await expect(page.getByRole("heading", { name: "Médias" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByRole("link", { name: "Projets" })).toBeHidden();
});

test("Q-06 : le mode choisi reste après un rechargement", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await screens.articles!(page);
  await page.getByRole("button", { name: "Mode sombre" }).click();
  await expect(page.getByRole("button", { name: "Mode clair" })).toBeVisible();
  await page.goto(`${admin}/connexion`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("SEC-09 : un jeton trop ancien est remplacé sans déranger Harold", async ({ page }) => {
  let refusals = 0;
  const server = await pretend(
    page,
    { step: "SIGNED_OUT", closing: null, inactiveIn: null, endsIn: null },
    {
      "/api/sign-in/password": () => {
        if (refusals++ === 0) {
          return new Refused({ problem: "TOKEN" }, 403);
        }
        server.session = { ...signedIn, step: "CODE" };
        return null;
      },
    },
  );
  await page.goto(`${admin}/connexion`);
  await page.getByLabel("E-mail").fill("harold@example.com");
  await page.getByLabel("Mot de passe", { exact: true }).fill("un mot de passe assez long");
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Code à six chiffres" })).toBeVisible();
});

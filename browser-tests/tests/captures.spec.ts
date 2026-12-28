import { expect, test } from "@playwright/test";
import { admin, call, categories, draw, project, screens, send, signInForReal, withAccount } from "./admin.ts";
import { fillBlog, read } from "./blog.ts";
import { SENT, answerWith, fill, sendButton } from "./contact.ts";
import { languages, modes, pages, settle } from "./pages.ts";
import { emptySite, fillSite } from "./portfolio.ts";

// Chaque écran est comparé à sa dernière version validée. Après un changement voulu :
// docker compose run --rm browser-tests --update-snapshots=changed captures
const widths = [360, 768, 1440];

for (const { name, ...paths } of pages.filter((page) => ["composants", "mentions-legales", "confidentialite"].includes(page.name))) {
  for (const language of languages) {
    for (const colorScheme of modes) {
      for (const width of widths) {
        test(`Q-03, Q-06 : ${name}, ${language}, ${colorScheme}, ${width} pixels`, async ({ browser }) => {
          const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", viewport: { width, height: 830 } });
          const page = await context.newPage();
          await page.goto(paths[language]);
          await settle(page);
          await expect(page).toHaveScreenshot(`${name}-${language}-${colorScheme}-${width}.png`, { fullPage: true });
          await context.close();
        });
      }
    }
  }
}

// Les pages d'un seul message. La seconde vient de Caddy, devant un site arrêté.
const alone = "http://localhost:8091";
const messagePages = { introuvable: ["/fr/nulle-part", "/en/nowhere"], "je-reviens-vite": [`${alone}/fr`, `${alone}/en`] };
for (const [name, addresses] of Object.entries(messagePages)) {
  for (const colorScheme of modes) {
    test(`Q-03, Q-06, SEC-13 : ${name}, dans les deux langues, ${colorScheme}`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, reducedMotion: "reduce" });
      const page = await context.newPage();
      for (const [i, address] of addresses.entries()) {
        for (const width of widths) {
          await page.setViewportSize({ width, height: 830 });
          await page.goto(address);
          await expect(page.locator(".page-message .fil path").first()).toHaveAttribute("d", /^M/);
          await settle(page);
          await expect.soft(page).toHaveScreenshot(`${name}-${languages[i]}-${colorScheme}-${width}.png`, { fullPage: true });
        }
      }
      await context.close();
    });
  }
}

// Sur une page entière, la vapeur et les symboles sont trop petits pour faire échouer une comparaison : l'avatar a donc ses captures.
for (const colorScheme of modes) {
  for (const width of widths) {
    test(`D-2.8, Q-06 : avatar immobile, ${colorScheme}, ${width} pixels`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", viewport: { width, height: 830 } });
      const page = await context.newPage();
      await page.goto("/fr");
      await settle(page);
      const steam = (await page.locator(".vapeur--immobile").boundingBox())!;
      const clip = { x: steam.x - steam.width, y: steam.y - 20, width: steam.width * 2, height: steam.height + 60 };
      await expect(page).toHaveScreenshot(`avatar-${colorScheme}-${width}.png`, { clip });
      await context.close();
    });
  }
}

test("Menu du téléphone ouvert", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto("/fr/realisations");
  await page.getByRole("button", { name: "Menu" }).click();
  await settle(page);
  await expect(page).toHaveScreenshot("menu-telephone.png");
  await context.close();
});

test("Q-03, Q-06 : accueil, À propos, Réalisations et Contact, dans les deux langues et les deux modes", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await withAccount(async () => {
    await signInForReal(page);
    await fillSite(page);
    const filled = pages.filter(({ name }) => ["accueil", "a-propos", "realisations", "contact"].includes(name));
    // Chaque mode a sa fenêtre : les deux avancent ensemble.
    await Promise.all(
      modes.map(async (colorScheme) => {
        const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", baseURL: admin.replace("admin.", "") });
        const visitor = await context.newPage();
        for (const { name, ...paths } of filled) {
          for (const language of languages) {
            for (const width of widths) {
              await visitor.setViewportSize({ width, height: 830 });
              await visitor.goto(paths[language], { waitUntil: "networkidle" });
              await settle(visitor);
              await expect.soft(visitor).toHaveScreenshot(`${name}-${language}-${colorScheme}-${width}.png`, { fullPage: true });
            }
          }
        }
        await context.close();
      }),
    );
    await emptySite(page);
  });
});

test("Q-03, Q-06 : page d'un projet, dans les deux langues et les deux modes", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await withAccount(async () => {
    await signInForReal(page);
    const empty = async () => {
      for (const { id } of (await call<{ id: string }[]>(page, "/api/projects")).body) {
        await call(page, `/api/projects/${id}/delete`, {});
      }
    };
    // Le site d'essai est à nous : un projet laissé par un test interrompu changerait la page.
    await empty();
    const known = (await call<typeof categories>(page, "/api/categories")).body;
    const picture = await draw(page, { width: 1600, height: 1000, type: "image/png", corner: "#1f4fd8", rest: "#b9c8f2" });
    const image = (await send<{ id: string }>(page, "/api/images", "essai.png", picture)).body.id;
    await call(page, `/api/images/${image}/description`, { french: "Deux couleurs.", english: "Two colours." });
    const view = { image, caption: { fr: "Une légende.", en: "A caption." }, description: { fr: "Deux couleurs.", en: "Two colours." } };
    const online = async (content: object) => {
      const { body } = await call<typeof project>(page, "/api/projects", { content: { ...project.content, categories: [known[0]!.id], image, views: [], ...content }, homePlace: 0 });
      await call(page, `/api/projects/${body.id}/publish`, { version: body.version });
      return body;
    };
    await online({ title: { fr: "Comparateur", en: "Comparator" }, categories: [known[1]!.id], image: null, month: "2026-08" });
    const { addresses } = await online({ demo: "https://example.com/", views: [view, view] });
    for (const [language, path] of [["fr", addresses.french], ["en", addresses.english]] as const) {
      for (const colorScheme of modes) {
        for (const width of widths) {
          const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", viewport: { width, height: 830 }, baseURL: admin.replace("admin.", "") });
          const visitor = await context.newPage();
          await visitor.goto(path, { waitUntil: "networkidle" });
          await settle(visitor);
          // Toutes les tailles sont comparées, même si la première a changé.
          await expect.soft(visitor).toHaveScreenshot(`projet-${language}-${colorScheme}-${width}.png`, { fullPage: true });
          await context.close();
        }
      }
    }
    await empty();
    await call(page, `/api/images/${image}/delete`, {});
  });
});

test("Q-03, Q-06 : le blog, un article et les derniers articles de l'accueil, dans les deux langues et les deux modes", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await withAccount(async () => {
    await signInForReal(page);
    await emptySite(page);
    const [article] = await fillBlog(page, 8);
    await Promise.all(
      modes.map(async (colorScheme) => {
        const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", baseURL: admin.replace("admin.", "") });
        const visitor = await context.newPage();
        for (const [language, blog, home, reading] of [["fr", "/fr/blog", "/fr", article!.addresses.french], ["en", "/en/blog", "/en", article!.addresses.english]] as const) {
          for (const width of widths) {
            await visitor.setViewportSize({ width, height: 830 });
            for (const [name, path] of [["blog", blog], ["article", reading], ["accueil-articles", home]] as const) {
              await (name === "article" ? read(visitor, path) : visitor.goto(path));
              await visitor.waitForLoadState("networkidle");
              // Un article porte la date du jour, qui changerait la photo chaque matin.
              await visitor.evaluate(() => {
                document.querySelectorAll("main time").forEach((time) => (time.textContent = "18.12.2026"));
                document.querySelectorAll("[data-month] h3").forEach((month) => (month.textContent = "Mois"));
              });
              await settle(visitor);
              const photo = `${name}-${language}-${colorScheme}-${width}.png`;
              if (name === "accueil-articles") {
                await expect.soft(visitor.locator("section[aria-labelledby=derniers]")).toHaveScreenshot(photo);
              } else {
                await expect.soft(visitor).toHaveScreenshot(photo, { fullPage: true });
              }
            }
          }
        }
        await context.close();
      }),
    );
    await emptySite(page);
  });
});

test("Q-03, Q-06, U-07 : Contact, avec ses erreurs, un refus, puis la confirmation", async ({ browser }) => {
  test.setTimeout(120_000);
  await Promise.all(
    modes.map(async (colorScheme) => {
      const context = await browser.newContext({ colorScheme, reducedMotion: "reduce" });
      const page = await context.newPage();
      for (const width of widths) {
        await page.unrouteAll();
        await answerWith(page, "LOST", SENT);
        await page.setViewportSize({ width, height: 830 });
        await page.goto("/fr/contact");
        const photo = async (state: string) => {
          await settle(page);
          await page.mouse.move(0, 0);
          // Le CV peut manquer : il vient d'un autre test. Le formulaire et l'enveloppe suffisent ici.
          await page.locator(".joindre").evaluate((others) => ((others as HTMLElement).style.display = "none"));
          await expect.soft(page.locator("[data-contact]")).toHaveScreenshot(`contact-${state}-${colorScheme}-${width}.png`);
        };
        await page.getByRole("radio", { name: "Autre" }).check();
        await sendButton(page).click();
        await expect(page.locator(".faute:visible")).toHaveCount(4);
        await photo("erreurs");
        await fill(page);
        await sendButton(page).click();
        await expect(page.locator(".refus")).toBeVisible();
        await photo("refus");
        await sendButton(page).click();
        await expect(page.getByRole("heading", { name: "Message envoyé." })).toBeVisible();
        await photo("envoye");
      }
      await context.close();
    }),
  );
});

// L'administration : les écrans qui réunissent tous ses composants.
const adminScreens = [
  ...["connexion-fausse", "code", "lien-telephone", "lien-codes", "reglages", "sauvegarde-manquee", "confirmer", "toujours-la"],
  ...["medias", "medias-envoi", "medias-refus", "image", "cv-refus"],
  ...["projets", "projet", "projet-a-traduire", "projet-manques", "projet-hors-ligne", "categories"],
  ...["profil", "competence", "experiences", "experience-a-traduire", "pages", "page-a-traduire"],
  ...["articles", "article", "article-formule", "article-graphique", "article-publier", "etiquettes"],
  ...["messages", "message", "message-repondu", "message-supprimer", "objets-trop"],
];

for (const name of adminScreens) {
  for (const colorScheme of modes) {
    for (const width of [360, 1440]) {
      test(`Q-03, Q-06 : administration, ${name}, ${colorScheme}, ${width} pixels`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, reducedMotion: "reduce", viewport: { width, height: 830 } });
        const page = await context.newPage();
        // « 21 décembre » deviendrait « 21 décembre 2026 » l'année suivante.
        await page.clock.setFixedTime(new Date(2026, 11, 25, 14, 30));
        await screens[name]!(page);
        // Un bouton survolé change de couleur : la souris attend dans un coin.
        await page.mouse.move(0, 0);
        await settle(page);
        // Une boîte se pose sur l'écran : la page qui continue dessous ne se voit pas.
        const fullPage = (await page.getByRole("dialog").count()) === 0;
        if (!fullPage) {
          // La boîte change de hauteur pendant l'envoi d'un fichier, et Chrome garde parfois une ligne de l'ancien dessin, un pixel trop bas.
          await page.getByRole("dialog").evaluate((box) => {
            box.style.display = "none";
            box.getBoundingClientRect();
            box.style.display = "";
          });
        }
        if (fullPage) {
          // La barre d'un éditeur suit le défilement, et un ordinateur lent ne s'arrête pas toujours au même endroit.
          await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        }
        await expect(page).toHaveScreenshot(`admin-${name}-${colorScheme}-${width}.png`, { fullPage });
        await context.close();
      });
    }
  }
}

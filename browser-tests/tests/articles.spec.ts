import { type Page, expect, test } from "@playwright/test";
import { type Block } from "./article.ts";
import {
  Refused,
  addBlock,
  admin,
  article,
  articleText,
  block,
  call,
  draw,
  leaveOffline,
  noNetwork,
  openArticle,
  openBox,
  openProfile,
  screens,
  send,
  signInForReal,
  tags,
  withAccount,
} from "./admin.ts";

test.use({ contextOptions: { reducedMotion: "reduce" } });

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const box = (page: Page) => page.getByRole("dialog");
const saved = (page: Page) => expect(page.locator(".ad-heure")).toHaveText("Enregistré");
const latex = (page: Page) => page.getByLabel("Formule, avec les boutons ou en LaTeX");
const address = `${admin}/articles/${article.id}`;

/** Ouvre un article qui n'a que ces blocs, et met le curseur à la fin du premier. */
async function openText(page: Page, ...written: Block[]) {
  const content = { ...article.content, blocks: written };
  const server = await openArticle(page, { content });
  await block(page, 0).click();
  await page.keyboard.press("End");
  await expect(articleText(page)).toBeFocused();
  return server;
}
const paragraph = (html: string): Block => ({ kind: "PARAGRAPH", html });

/** Choisit les derniers signes au clavier, comme Harold. L'éditeur suit la sélection un instant après. */
async function selectBack(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
  await expect(page.getByRole("toolbar", { name: "Mise en forme" })).toBeVisible();
}

/** Copie ce contenu depuis une vraie page, comme depuis Word ou un tableur. */
async function copy(page: Page, html: string): Promise<void> {
  const other = await page.context().newPage();
  await other.setContent(`<div contenteditable>${html}</div>`);
  await other.locator("div").first().click();
  await other.keyboard.press("Control+a");
  await other.keyboard.press("Control+c");
  await other.close();
  await page.bringToFront();
}

test("A-03 : la liste montre l'état ou la date de chaque article, et se filtre", async ({ page }) => {
  await screens.articles!(page);
  const lines = page.locator(".ad-liste > li");
  await expect(lines).toHaveCount(5);
  await expect(lines.nth(0)).toContainText("Brouillon");
  await expect(lines.nth(1)).toContainText("Article sans titre");
  await expect(lines.nth(2)).toContainText("Machine Learning");
  await expect(lines.nth(2)).toContainText("2 décembre 2026");
  await expect(lines.nth(3)).toContainText("Finance, Machine Learning");
  await expect(lines.nth(3)).toContainText("À mettre à jour");
  await expect(lines.nth(3)).not.toContainText("2026");
  // Le dessin de la première étiquette, vraiment tracé.
  expect((await lines.nth(4).locator("use").boundingBox())!.width).toBeGreaterThan(20);
  await button(page, "Brouillons").click();
  await expect(lines).toHaveCount(2);
  await button(page, "En ligne").click();
  await expect(lines).toHaveCount(3);
  await page.getByRole("link", { name: article.content.title }).click();
  await expect(page).toHaveURL(address);
  await expect(field(page, "Titre")).toHaveValue(article.content.title);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Articles", level: 1 })).toBeVisible();
});

test("A-06, U-10 : un nouvel article se crée à la première phrase, et « Entrée » mène du titre au texte", async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  const answer = (body: Record<string, unknown>) => {
    sent.push(body);
    return { ...article, status: "DRAFT", online: false, version: sent.length, content: body.content };
  };
  await openArticle(page, {}, { "POST /api/articles": answer, [`POST /api/articles/${article.id}`]: answer });
  await button(page, "Articles").click();
  await button(page, "Écrire").click();
  await expect(button(page, "Supprimer")).toBeHidden();
  await field(page, "Titre").pressSequentially("Un titre");
  await page.keyboard.press("Enter");
  await expect(field(page, "Phrase de présentation")).toBeFocused();
  await page.keyboard.type("Une phrase");
  await page.keyboard.press("Enter");
  await expect(articleText(page)).toBeFocused();
  await page.keyboard.type("Le premier mot");
  await expect(page).toHaveURL(address);
  await saved(page);
  // Le curseur n'a pas bougé pendant les enregistrements.
  await page.keyboard.type(", puis la suite.");
  await field(page, "IA").check();
  await field(page, "Machine Learning").check();
  await expect.poll(() => sent.at(-1)!.content).toEqual({
    title: "Un titre",
    phrase: "Une phrase",
    // Dans l'ordre des réglages, pas dans celui des clics.
    tags: [tags[0]!.id, tags[1]!.id],
    cover: null,
    blocks: [paragraph("Le premier mot, puis la suite.")],
  });
  expect(sent.at(-1)!.version).toBe(sent.length - 1);
});

test("A-04 : chaque mise en forme s'applique puis se retire", async ({ page }) => {
  const server = await openText(page, paragraph("Voici un mot"));
  const written = () => server.blocks()[0]!.html;
  for (const [name, tag] of [["Gras", "strong"], ["Italique", "em"], ["Surligner", "mark"]] as const) {
    await page.keyboard.press("End");
    await selectBack(page, 3);
    await expect(button(page, name)).toHaveAttribute("aria-pressed", "false");
    await button(page, name).click();
    await expect.poll(written).toBe(`Voici un <${tag}>mot</${tag}>`);
    await expect(button(page, name)).toHaveAttribute("aria-pressed", "true");
    await button(page, name).click();
    await expect.poll(written).toBe("Voici un mot");
  }
});

test("A-04, SEC-07 : un lien et une définition s'ajoutent, se corrigent et se retirent", async ({ page }) => {
  const server = await openText(page, paragraph("Voici un mot"));
  const written = () => server.blocks()[0]!.html;
  await selectBack(page, 3);
  await button(page, "Lien").click();
  await expect(field(page, "Adresse")).toBeFocused();
  await field(page, "Adresse").fill("javascript:alert(1)");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await field(page, "Adresse").fill("https://example.org/etude");
  await page.keyboard.press("Enter");
  await expect.poll(written).toContain('<a href="https://example.org/etude"');
  await expect(articleText(page)).toBeFocused();
  await page.keyboard.type(" suivi");
  await expect.poll(written).toMatch(/>mot<\/a> suivi$/);
  await block(page, 0).locator("a").dblclick();
  await button(page, "Lien").click();
  await button(page, "Retirer").click();
  await expect.poll(written).toBe("Voici un mot suivi");

  // Une définition : son mot est déjà rempli, sa phrase se lit à côté du texte.
  await page.keyboard.press("End");
  await selectBack(page, 5);
  await button(page, "Définition").click();
  await expect(field(page, "Mot")).toHaveValue("suivi");
  await expect(field(page, "En une phrase courte")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(box(page).getByRole("alert")).toHaveText("Ce champ est vide.");
  await expect(field(page, "En une phrase courte")).toBeFocused();
  await page.keyboard.type("Ce qui vient après");
  await page.keyboard.press("Enter");
  await expect.poll(written).toBe('Voici un mot <dfn data-word="suivi" data-note="ce qui vient après">suivi</dfn>');
  await expect(page.getByRole("note")).toHaveText("suivi\u00a0: ce qui vient après");
  await block(page, 0).locator("dfn").click();
  await button(page, "Retirer").click();
  await expect.poll(written).toBe("Voici un mot suivi");
  await expect(page.getByRole("note")).toHaveCount(0);
});

test("B-01 : une formule s'écrit dans une phrase, se corrige et se retire", async ({ page }) => {
  const server = await openText(page, paragraph("La moyenne x"));
  const written = () => server.blocks()[0]!.html;
  await selectBack(page, 1);
  await button(page, "Formule").click();
  await expect(latex(page)).toBeFocused();
  await expect(latex(page)).toHaveValue("x");
  await latex(page).fill("\\bar{x} \\in \\mathbb{R}");
  // Les navigateurs ne suivent plus la façon dont KaTeX écrit cette lettre : le bon signe la remplace.
  await expect.poll(written).toMatch(/^La moyenne <math data-latex="\\bar\{x\} \\in \\mathbb\{R\}">.*ℝ.*<\/math>$/);
  await latex(page).fill("\\bar{x");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(latex(page)).toBeHidden();
  await expect(articleText(page)).toBeFocused();
  await page.keyboard.type(", puis la suite");
  await expect.poll(written).toMatch(/<\/math>, puis la suite$/);
  // Retirée, elle redevient ce qui était écrit.
  await block(page, 0).locator("[data-inline]").click();
  await latex(page).fill("x");
  await button(page, "Retirer la formule").click();
  await expect.poll(written).toBe("La moyenne x, puis la suite");
  await expect(latex(page)).toBeHidden();
});

test("A-04 : un article entier s'écrit au clavier", async ({ page, browserName }) => {
  const server = await openText(page, paragraph(""));
  const kinds = () => server.blocks().map(({ kind }) => kind);
  // Safari ne s'arrête sur les boutons qu'avec Option + Tab, sauf réglage contraire. Ici, c'est le texte qui donne le focus au bouton.
  const add = async (name: string) => {
    await page.keyboard.press("Tab");
    await expect(page.locator('.ad-poignee[tabindex="0"]')).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Paragraphe" })).toBeFocused();
    for (let i = 0; i < 12 && !(await page.getByRole("menuitem", { name, exact: true }).evaluate((item) => item === document.activeElement)); i++) {
      await page.keyboard.press("ArrowDown");
    }
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(articleText(page)).toBeFocused();
  };
  await expect(articleText(page)).toBeFocused();
  await page.keyboard.type("Un début.");
  await add("Titre");
  await page.keyboard.type("Une partie");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Son texte.");
  await add("Sous-titre");
  await page.keyboard.type("Un détail");
  await add("Liste");
  await page.keyboard.type("un");
  await page.keyboard.press("Enter");
  await page.keyboard.type("deux");
  // Une ligne vide termine la liste.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await add("Citation");
  await page.keyboard.type("Des mots");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Quelqu’un");
  await page.keyboard.press("Enter");
  await add("Code");
  await page.keyboard.type("si vrai:");
  await page.keyboard.press("Enter");
  await page.keyboard.type("    fin");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("La fin.");
  await add("À retenir");
  await page.keyboard.type("Une idée");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Deux idées");
  await expect.poll(() => server.blocks().at(-1)!.items).toEqual(["Une idée", "Deux idées"]);
  expect(server.blocks(), browserName).toEqual([
    paragraph("Un début."),
    { kind: "HEADING", text: "Une partie" },
    paragraph("Son texte."),
    { kind: "SUBHEADING", text: "Un détail" },
    { kind: "LIST", numbered: false, items: ["un", "deux"] },
    { kind: "QUOTE", html: "Des mots", author: "Quelqu’un" },
    { kind: "CODE", language: "", text: "si vrai:\n    fin" },
    paragraph("La fin."),
    { kind: "TAKEAWAYS", items: ["Une idée", "Deux idées"] },
  ]);
  // Il n'y a qu'un « À retenir » : le menu mène à celui qui existe.
  await add("À retenir");
  await saved(page);
  expect(kinds().filter((kind) => kind === "TAKEAWAYS")).toHaveLength(1);
});

test("B-01 : une formule s'écrit en LaTeX ou avec les boutons, et chaque terme reçoit ses mots", async ({ page }) => {
  const server = await openText(page, paragraph("Un début."));
  await addBlock(page, "Formule");
  await expect(latex(page)).toBeFocused();
  await expect(latex(page)).toBeInViewport();
  type Formula = { latex: string; terms: { mathml: string; label: string; operator: boolean }[]; key: number; spoken: string };
  const formula = () => server.blocks()[1] as unknown as Formula;
  await latex(page).fill("z = ");
  await button(page, "a/b, fraction").click();
  await expect(latex(page)).toBeFocused();
  await page.keyboard.type("x - ");
  await button(page, "Sigma").click();
  await expect.poll(() => formula()?.latex).toContain("\\sigma");
  await latex(page).fill("z = \\frac{x - \\mu}{\\sigma}");
  await expect.poll(() => formula()?.terms.map(({ operator }) => operator)).toEqual([false, true, false]);
  expect(formula().terms[2]!.mathml).toContain("<mfrac>");
  await field(page, "Mots sous le terme 1").fill("l’écart");
  await field(page, "Mots sous le terme 2").fill("mesuré en écarts-types");
  await field(page, "En bleu, terme 2").click();
  await expect(field(page, "En bleu, terme 2")).toHaveAttribute("aria-pressed", "true");
  await field(page, "En toutes lettres, pour la lecture à voix haute").fill("z égale x moins mu, sur sigma.");
  await expect.poll(() => formula()).toMatchObject({ key: 2, spoken: "z égale x moins mu, sur sigma." });
  expect(formula().terms.map(({ label }) => label)).toEqual(["l’écart", "", "mesuré en écarts-types"]);

  // Une écriture inachevée se dit, et le dernier dessin juste reste.
  await latex(page).fill("z = \\frac{x");
  await expect(page.getByRole("alert")).toHaveText("Il manque la fin de la formule\u00a0: une accolade } n’est pas fermée.");
  await latex(page).fill("z = \\inconnu");
  await expect(page.getByRole("alert")).toHaveText("Cette formule n’est pas reconnue. La dernière version juste reste affichée.");
  await saved(page);
  expect(formula().terms[2]!.mathml).toContain("<mfrac>");
  await page.keyboard.press("Escape");
  await expect(latex(page)).toBeHidden();
  await expect(button(page, "Modifier la formule")).toBeFocused();
});

test("B-01 : un graphique se remplit, se colle depuis un tableur et garde trois courbes au plus", async ({ page }) => {
  const server = await openText(page, paragraph("Un début."));
  await addBlock(page, "Graphique");
  await expect(field(page, "Nom de l’axe")).toBeVisible();
  type Chart = { title: string; axis: string; marks: string[]; curves: { name: string; values: (number | null)[] }[]; key: number; spoken: string };
  const chart = () => server.blocks()[1] as unknown as Chart;
  await field(page, "Titre du graphique").fill("Une hausse");
  await field(page, "Nom de l’axe").fill("Mois");
  await field(page, "Nom de la courbe 1").fill("Ventes");
  await field(page, "Ventes, 2").fill("-3,5");
  await button(page, "Ajouter une courbe").click();
  await expect(field(page, "Nom de la courbe 2")).toBeFocused();
  await field(page, "Ce que montre le graphique, pour la lecture à voix haute").fill("Les ventes montent.");
  await expect.poll(() => chart()?.curves.length).toBe(2);
  expect(chart()).toMatchObject({ title: "Une hausse", axis: "Mois", spoken: "Les ventes montent." });
  expect(chart().curves[0]!.values[1]).toBe(-3.5);
  await expect(page.locator(".ad-courbes svg")).toBeVisible();

  const cells = (rows: string[][]) => `<table>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</table>`;
  await copy(page, cells([["Mois", "Jan", "Fév", "Mars", "Avril", "Mai"], ["Ventes", "1", "2,5", "", "4", "5"], ["Coûts", "2", "2", "1", "1", "1"], ["Marge", "0", "1", "1", "3", "4"], ["Trop", "9", "9", "9", "9", "9"]]));
  await button(page, "Coller un tableau").click();
  await expect(page.getByText("Copiez vos cellules, puis collez-les dans la première case.")).toBeVisible();
  await page.keyboard.press("Control+v");
  await expect.poll(() => chart().curves.map(({ name }) => name)).toEqual(["Ventes", "Coûts", "Marge"]);
  await expect(page.getByText("Un graphique montre trois courbes au plus.")).toBeVisible();
  expect(chart().marks).toEqual(["Jan", "Fév", "Mars", "Avril", "Mai"]);
  expect(chart().curves[0]!.values).toEqual([1, 2.5, null, 4, 5]);
  await expect(button(page, "Ajouter une courbe")).toBeHidden();
  await field(page, "Nom de la courbe 3").focus();
  await button(page, "Supprimer la courbe").click();
  await expect.poll(() => chart().curves.length).toBe(2);
});

test("B-01 : un tableau se remplit case par case ou d'un seul collage, et un code garde ses espaces", async ({ page }) => {
  const server = await openText(page, paragraph("Un début."));
  const rows = () => server.blocks()[1]?.rows as string[][];
  await copy(page, "<table><tr><td>A</td><td>B</td><td>C</td><td>D</td></tr><tr><td>1</td><td>2</td><td>3</td><td>4</td></tr><tr><td>5</td><td>6</td><td>7</td><td>8</td></tr></table>");
  await addBlock(page, "Tableau");
  await expect(field(page, "Titre de la colonne 1")).toBeFocused();
  await page.keyboard.press("Control+v");
  await expect.poll(rows).toEqual([["A", "B", "C", "D"], ["1", "2", "3", "4"], ["5", "6", "7", "8"]]);
  await field(page, "D, ligne 2").click();
  await button(page, "Ajouter une ligne").click();
  await expect(field(page, "A, ligne 3")).toBeFocused();
  await field(page, "D, ligne 3").fill("neuf");
  await button(page, "Ajouter une colonne").click();
  await expect(field(page, "Titre de la colonne 5")).toBeFocused();
  await expect.poll(() => rows().map((row) => row.length)).toEqual([5, 5, 5, 5]);
  await field(page, "A, ligne 1").click();
  await button(page, "Supprimer la colonne").click();
  await button(page, "Supprimer la ligne").click();
  await expect.poll(rows).toEqual([["B", "C", "D", ""], ["6", "7", "8", ""], ["", "", "neuf", ""]]);

  await copy(page, "<pre>def f(x):\n    if x &lt; 1:\n        return x\n</pre>");
  await addBlock(page, "Code");
  await page.keyboard.press("Control+v");
  await field(page, "Langage").fill("Python");
  await expect.poll(() => server.blocks()[2]).toMatchObject({ kind: "CODE", language: "Python" });
  expect((server.blocks()[2]!.text as string).trimEnd()).toBe("def f(x):\n    if x < 1:\n        return x");
});

test("B-02 : trois images se comparent, et le retour garde la première", async ({ page }) => {
  const server = await openText(page, paragraph("Un début."));
  await addBlock(page, "Image");
  await box(page).getByRole("button", { name: "atelier.jpg" }).click();
  await expect(box(page)).toBeHidden();
  const pictures = () => (server.blocks()[1]?.pictures as { image: string | null; name: string }[] | undefined)?.map(({ image, name }) => [image?.at(-1) ?? null, name]);
  await expect.poll(pictures).toEqual([["3", ""]]);
  await button(page, "Comparer trois images").click();
  await button(page, "Choisir l’image 2").click();
  await box(page).getByRole("button", { name: "mesures.png" }).click();
  await field(page, "Nom de l’image 2").fill("Mesures");
  await expect.poll(pictures).toEqual([["3", ""], ["4", "Mesures"], [null, ""]]);
  await button(page, "Revenir à une seule image").click();
  await expect.poll(pictures).toEqual([["3", ""]]);
});

test("A-04, SEC-07 : un texte collé ne garde que ses mots et ses paragraphes", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  const server = await openText(page, paragraph("Avant "));
  await copy(page, '<h1 onclick="document.title = 1">Un titre</h1><p>Un <b>mot</b> <a href="https://example.org">lié</a></p><img src="x">');
  await page.keyboard.press("End");
  await page.keyboard.press("Control+v");
  await expect.poll(() => server.blocks().map(({ kind }) => kind)).not.toEqual(["PARAGRAPH"]);
  expect(server.blocks().map(({ html }) => (html as string).trim()).join(" ")).toBe("Avant Un titre Un mot lié");
  await expect(articleText(page).locator("b, strong, a, img:not(.ProseMirror-separator)")).toHaveCount(0);
  // Un passage de l'article, lui, garde ses mises en forme.
  await page.keyboard.press("Enter");
  await page.keyboard.type("gras");
  await selectBack(page, 4);
  await button(page, "Gras").click();
  await page.keyboard.press("Control+c");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Control+v");
  await expect.poll(() => server.blocks().at(-1)!.html).toBe("<strong>grasgras</strong>");
  expect(problems).toEqual([]);
});

test("U-10 : un bloc se déplace, se supprime et revient, sans jamais disparaître d'un coup", async ({ page }) => {
  const server = await openArticle(page);
  const kinds = () => server.blocks().map(({ kind }) => kind);
  const before = kinds();
  await block(page, 1).click();
  await addBlock(page, "Monter");
  await expect.poll(() => kinds().slice(0, 2)).toEqual(["HEADING", "PARAGRAPH"]);
  await expect(page.locator('.ad-poignee[tabindex="0"]')).toBeFocused();
  await addBlock(page, "Descendre");
  await expect.poll(kinds).toEqual(before);
  await addBlock(page, "Supprimer");
  await expect.poll(() => kinds().length).toBe(before.length - 1);
  await page.keyboard.press("Control+z");
  await expect.poll(kinds).toEqual(before);

  // « Retour arrière » choisit d'abord la formule, puis la supprime. Une lettre ne la remplace pas.
  await block(page, 4).locator("figcaption, .ad-legende").first().waitFor();
  await block(page, 2).click();
  await addBlock(page, "Paragraphe");
  await expect(articleText(page)).toBeFocused();
  await page.keyboard.type("Entre deux");
  await page.keyboard.press("Delete");
  await expect(page.locator(".ad-bloc--formula")).toHaveClass(/ProseMirror-selectednode/);
  await page.keyboard.type("x");
  await expect(page.locator(".ad-bloc--formula")).toBeVisible();
  await page.keyboard.press("Backspace");
  await expect(page.locator(".ad-bloc--formula")).toHaveCount(0);

  // « À retenir » reste le dernier bloc.
  await block(page, before.length - 1).click();
  await page.locator('.ad-poignee[tabindex="0"]').click();
  await expect(page.getByRole("menuitem", { name: "Supprimer" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Monter" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
});

test("V-13, R-06 : ce qui manque se lit dans une liste, et chaque ligne mène à l'endroit", async ({ page }) => {
  const missing = (...fields: string[]) => fields.map((name) => ({ field: name, language: "FRENCH" as const }));
  const all = missing("cover", "title", "phrase", "tags", "text", "blocks.3.spoken", "blocks.5.pictures", "blocks.7.spoken");
  await openArticle(page, { missing: all, content: { ...article.content, cover: null } });
  const lead = async (name: string) => {
    await button(page, "Mettre à jour").click();
    await expect(box(page).getByRole("listitem")).toHaveText([
      "Image de couverture",
      "Titre",
      "Phrase de présentation",
      "Une étiquette",
      "Le texte",
      "La formule en toutes lettres",
      "Une image à choisir",
      "Ce que montre le graphique",
    ]);
    await box(page).getByRole("button", { name }).click();
  };
  await lead("Image de couverture");
  await expect(button(page, "Choisir l’image de couverture")).toBeFocused();
  await lead("Phrase de présentation");
  await expect(field(page, "Phrase de présentation")).toBeFocused();
  await lead("Une étiquette");
  await expect(field(page, "Machine Learning")).toBeFocused();
  await lead("Le texte");
  await expect(articleText(page)).toBeFocused();
  await lead("La formule en toutes lettres");
  await expect(field(page, "En toutes lettres, pour la lecture à voix haute")).toBeFocused();
  await lead("Ce que montre le graphique");
  await expect(field(page, "Ce que montre le graphique, pour la lecture à voix haute")).toBeFocused();
  await expect(field(page, "Ce que montre le graphique, pour la lecture à voix haute")).toBeInViewport();
});

test("R-06 : une image sans description mène à sa fiche dans Médias", async ({ page }) => {
  await openArticle(page, { missing: [{ field: "cover.description", language: "FRENCH" }] });
  await button(page, "Mettre à jour").click();
  await box(page).getByRole("button", { name: "Description de l’image de couverture" }).click();
  await expect(page).toHaveURL(`${admin}/medias`);
  await expect(page.getByRole("dialog", { name: "courbe-apprentissage.png" })).toBeVisible();
});

test("A-06 : sans réseau, puis avec deux appareils, rien n'est perdu", async ({ page }) => {
  const path = `POST /api/articles/${article.id}`;
  let answer: "none" | "elsewhere" | "saved" = "none";
  let received: { force?: boolean; content?: typeof article.content } = {};
  await openArticle(page, {}, {
    [path]: (body) => {
      received = body;
      return answer === "none"
        ? noNetwork
        : answer === "elsewhere" && !body.force
          ? new Refused({ problem: "CHANGED_ELSEWHERE", changedAt: new Date(2026, 11, 25, 14, 32).toISOString() }, 409)
          : { ...article, version: 9, content: body.content };
    },
  });
  await block(page, 1).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" encore");
  await expect(page.locator(".ad-heure")).toHaveText("Non enregistré");
  await expect(page.getByRole("alert")).toContainText("Gardez l’onglet ouvert.");
  await leaveOffline(page, "Articles");
  await expect(block(page, 1)).toHaveText("Mesurer l’erreur encore");
  answer = "elsewhere";
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(box(page)).toHaveAccessibleName("Cet article a changé ailleurs");
  await button(page, "Garder ma version").click();
  await box(page).getByRole("button", { name: "Garder ma version" }).click();
  await saved(page);
  expect(received.force).toBe(true);
  expect(received.content!.blocks[1]).toEqual({ kind: "HEADING", text: "Mesurer l’erreur encore" });
  // Le texte rouvert est celui du serveur.
  answer = "elsewhere";
  await block(page, 1).click();
  await page.keyboard.type("?");
  await button(page, "Rouvrir l’article").click();
  await expect(block(page, 1)).toHaveText("Mesurer l’erreur");
});

test("B-03, V-12 : les étiquettes se nomment en français, et la seule d'un article ne se supprime pas", async ({ page }) => {
  let sent: typeof tags = [];
  await openBox(page, "Étiquettes du blog", {
    "POST /api/tags": ({ tags: all }) => {
      sent = all as typeof tags;
      return sent;
    },
  });
  await expect(box(page).getByLabel(/^English/)).toHaveCount(0);
  await button(page, "Supprimer Astuces").click();
  await expect(box(page).getByRole("alert")).toHaveText(
    "«\u00a0Astuces\u00a0» est la seule étiquette de «\u00a0Trois raccourcis pour gagner du temps\u00a0». Donnez-en d’abord une autre à cet article.",
  );
  await button(page, "Supprimer Finance").click();
  await button(page, "Ligne").click();
  await expect(box(page).locator("input").last()).toBeFocused();
  await page.keyboard.type("Lectures");
  await button(page, "Monter Lectures").click();
  await button(page, "Enregistrer").click();
  await expect(page.getByText("Le site est à jour.")).toBeVisible();
  expect(sent.map(({ id, name }) => [id, name])).toEqual([
    [tags[0]!.id, "Machine Learning"],
    [tags[1]!.id, "IA"],
    [null, "Lectures"],
    [tags[3]!.id, "Astuces"],
  ]);
});

test("P-07, R-21 : une compétence se relie à un article en ligne", async ({ page }) => {
  let sent: Record<string, unknown> = {};
  await openProfile(page, "Compétences", {
    "POST /api/skills": (body) => (sent = body),
    "POST /api/skills/d0000000-0000-4000-8000-000000000011": (body) => (sent = body),
  });
  await page.getByRole("button", { name: "Python" }).click();
  const choice = box(page).getByLabel("Article");
  // Un brouillon n'est pas proposé.
  await expect(choice.locator("option")).toHaveCount(4);
  await choice.selectOption({ label: article.content.title });
  await button(page, "Enregistrer").click();
  await expect(box(page)).toBeHidden();
  expect(sent.article).toBe(article.id);
});

test("U-10, Q-03 : sur un téléphone, le bouton « + » est sous le bloc et la barre tient sur deux lignes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openArticle(page);
  await block(page, 0).locator("p").first().click({ position: { x: 5, y: 10 } });
  const handle = page.locator('.ad-poignee[tabindex="0"]');
  const [plus, first] = [(await handle.boundingBox())!, (await block(page, 0).boundingBox())!];
  expect(plus.height).toBeGreaterThanOrEqual(44);
  expect(plus.y + plus.height).toBeLessThanOrEqual(first.y + first.height + 1);
  await handle.click();
  const menu = (await page.getByRole("menu").boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.y + menu.height).toBeLessThanOrEqual(844);
  await page.getByRole("menuitem", { name: "Citation" }).click();
  await page.keyboard.type("Des mots cités");
  await selectBack(page, 5);
  const bar = (await page.getByRole("toolbar", { name: "Mise en forme" }).boundingBox())!;
  expect(bar.width).toBeLessThanOrEqual(320);
  expect(bar.x + bar.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

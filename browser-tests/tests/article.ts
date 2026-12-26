// Un article inventé, avec chacun de ses éléments. Il sert aux écrans de l'administration et aux pages du blog.

export interface Block {
  kind: string;
  [part: string]: unknown;
}

const math = (inside: string) => `<math display="block"><mrow>${inside}</mrow></math>`;

/** @param pictures quatre images : une seule, puis trois à comparer */
export const blocks = (pictures: (string | null)[]): Block[] => [
  {
    kind: "PARAGRAPH",
    html: 'Au départ, le modèle se trompe beaucoup. Sa <dfn data-word="perte" data-note="un nombre qui mesure l’erreur du modèle">perte</dfn> est grande, et <mark>chaque étape la réduit</mark>, comme le montre <a href="https://example.org/">cette étude</a>.',
  },
  { kind: "HEADING", text: "Mesurer l’erreur" },
  {
    kind: "PARAGRAPH",
    html: 'On retire la moyenne <math data-latex="\\mu"><mrow><mi>μ</mi></mrow></math>, puis on divise par <strong>l’écart-type</strong>. Le <dfn data-word="gradient" data-note="la direction où l’erreur augmente le plus vite">gradient</dfn> donne la pente, et le <dfn data-word="pas" data-note="la distance parcourue à chaque étape">pas</dfn> la distance.',
  },
  {
    kind: "FORMULA",
    latex: "\\theta_{t+1} = \\theta_t - \\eta \\nabla L",
    terms: [
      { mathml: math("<msub><mi>θ</mi><mrow><mi>t</mi><mo>+</mo><mn>1</mn></mrow></msub>"), label: "les nouveaux réglages", operator: false },
      { mathml: math("<mo>=</mo>"), label: "", operator: true },
      { mathml: math("<msub><mi>θ</mi><mi>t</mi></msub>"), label: "les anciens", operator: false },
      { mathml: math("<mo>−</mo>"), label: "", operator: true },
      { mathml: math("<mi>η</mi><mi>∇</mi><mi>L</mi>"), label: "un pas dans la pente", operator: false },
    ],
    key: 4,
    spoken: "Les nouveaux réglages égalent les anciens, moins un pas dans la pente.",
  },
  { kind: "PICTURES", pictures: [{ image: pictures[0] ?? null, name: "", value: "" }], caption: "La descente vue de haut." },
  {
    kind: "PICTURES",
    pictures: ["Trop court", "Bien choisi", "Trop long"].map((name, i) => ({ image: pictures[i + 1] ?? null, name, value: `η = 0,${i + 1}` })),
    caption: "La même descente, avec trois longueurs de pas.",
  },
  { kind: "HEADING", text: "Voir l’erreur baisser" },
  {
    kind: "CHART",
    title: "L’erreur après chaque étape",
    axis: "Étape",
    marks: ["1", "2", "3", "4", "5"],
    curves: [
      { name: "Entraînement", values: [2.1, 1.4, 0.9, 0.7, 0.6] },
      { name: "Validation", values: [2.2, 1.6, null, 1.1, 1.15] },
    ],
    key: 0,
    caption: "Deux courbes inventées.",
    spoken: "L’erreur baisse, puis se stabilise vers 0,6.",
  },
  { kind: "SUBHEADING", text: "Compter avant de remplir" },
  { kind: "LIST", numbered: false, items: ["les cases vides, colonne par colonne ;", "les lignes en double, qui comptent deux fois la même information."] },
  { kind: "LIST", numbered: true, items: ["Mesurer.", "Corriger."] },
  {
    kind: "TABLE",
    rows: [
      ["Colonne", "Cases vides", "Traitement"],
      ["Surface", "0,4 %", "Retirer les lignes"],
      ["Année de construction", "31,8 %", ""],
    ],
    caption: "Les colonnes les plus touchées.",
  },
  { kind: "HEADING", text: "Écrire le calcul" },
  { kind: "CODE", language: "Python", text: 'pas = 0.1\nfor etape in range(5):\n    if perte < 1:\n        print("<b>assez</b>")' },
  { kind: "QUOTE", html: "Tous les modèles sont faux, mais certains sont utiles.", author: "George Box, statisticien" },
  { kind: "TAKEAWAYS", items: ["La perte mesure l’erreur.", "Le gradient donne la direction."] },
];

const inLine = '<math data-latex="\\sigma"><mrow><mi>σ</mi></mrow></math>';

/** Les cas limites de la fiche : dix titres, une puis trois courbes avec des valeurs négatives, huit colonnes, une citation sans auteur. */
export const limits: Block[] = [
  { kind: "HEADING", text: "Partie 1" },
  { kind: "PARAGRAPH", html: `On note ${inLine}, puis on continue.` },
  { kind: "HEADING", text: "Partie 2" },
  { kind: "CHART", title: "Une courbe", axis: "Jour", marks: ["Lundi", "Mardi", "Mercredi"], curves: [{ name: "Température", values: [-4, 1.5, -2] }], key: 0, caption: "", spoken: "Une courbe." },
  { kind: "HEADING", text: "Partie 3" },
  {
    kind: "CHART",
    title: "Trois courbes",
    axis: "Étape",
    marks: Array.from({ length: 12 }, (_, i) => String(i + 1)),
    curves: ["Un nom de courbe assez long", "Proche", "Loin"].map((name, curve) => ({ name, values: Array.from({ length: 12 }, (_, i) => (curve === 2 ? -i * 3 : i + curve / 10)) })),
    key: 1,
    caption: "",
    spoken: "Trois courbes.",
  },
  { kind: "HEADING", text: "Partie 4" },
  { kind: "TABLE", rows: Array.from({ length: 3 }, (_, row) => Array.from({ length: 8 }, (_, column) => (row ? String(row * 1000 + column) : `Colonne ${column + 1}`))), caption: "" },
  { kind: "HEADING", text: "Partie 5" },
  { kind: "QUOTE", html: `« Une citation avec ${inLine}. »`, author: "" },
  { kind: "HEADING", text: "Partie 6" },
  { kind: "LIST", numbered: true, items: [`Une ligne avec ${inLine}, ${"et des mots qui la rendent longue ".repeat(8)}`, "Courte."] },
  ...[7, 8, 9, 10].flatMap((part): Block[] => [{ kind: "HEADING", text: `Partie ${part}` }, { kind: "PARAGRAPH", html: "Quelques mots." }]),
];

/** Un paragraphe de ce nombre de mots. */
export const words = (count: number): Block => ({ kind: "PARAGRAPH", html: Array.from({ length: count }, (_, i) => (i ? "mot" : "Un")).join(" ") });

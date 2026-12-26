import katex from "katex";
import type { Term } from "./articles";

/**
 * Les formules : du LaTeX au MathML, le langage que les navigateurs dessinent seuls. KaTeX calcule pendant la frappe,
 * puis le serveur contrôle le résultat (SEC-07).
 */

/** Les mêmes listes que RichText : ce que l'éditeur montre est ce qui sera publié. */
const ELEMENTS = new Set(
  "math mrow mi mo mn mtext mspace mfrac msqrt mroot msub msup msubsup munder mover munderover mtable mtr mtd mstyle mpadded".split(" "),
);
const ATTRIBUTES = new Set(
  ("display stretchy fence separator accent accentunder displaystyle scriptlevel mathvariant width height depth rowspacing columnspacing " +
    "lspace rspace voffset minsize maxsize linethickness columnalign").split(" "),
);

/** Les lettres d'une autre forme : leur première place dans Unicode, puis celles rangées ailleurs. */
const LETTERS: Record<string, { upper: number; lower: number; digits?: number; greek?: [number, number]; elsewhere?: Record<string, string> }> = {
  bold: { upper: 0x1d400, lower: 0x1d41a, digits: 0x1d7ce, greek: [0x1d6a8, 0x1d6c2] },
  "bold-italic": { upper: 0x1d468, lower: 0x1d482, digits: 0x1d7ce, greek: [0x1d71c, 0x1d736] },
  "double-struck": {
    upper: 0x1d538,
    lower: 0x1d552,
    digits: 0x1d7d8,
    elsewhere: { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" },
  },
  script: {
    upper: 0x1d49c,
    lower: 0x1d4b6,
    elsewhere: { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" },
  },
  fraktur: { upper: 0x1d504, lower: 0x1d51e, elsewhere: { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" } },
  "sans-serif": { upper: 0x1d5a0, lower: 0x1d5ba, digits: 0x1d7e2 },
  monospace: { upper: 0x1d670, lower: 0x1d68a, digits: 0x1d7f6 },
};
const ACCENTS: Record<string, string> = { "ˊ": "\u0301", "ˋ": "\u0300", "^": "\u0302", "ˆ": "\u0302", "¨": "\u0308", "~": "\u0303", "˜": "\u0303", "¸": "\u0327" };

/** Les navigateurs ne suivent plus « mathvariant » : la lettre prend son propre signe, « ℝ » au lieu de « R ». */
function inItsForm(text: string, form: string): string {
  const letters = LETTERS[form];
  if (!letters) {
    return text;
  }
  return [...text]
    .map((letter) => {
      const code = letter.codePointAt(0)!;
      const place = (first: string, last: string, start: number | undefined) =>
        start !== undefined && letter >= first && letter <= last ? String.fromCodePoint(start + code - first.codePointAt(0)!) : null;
      return (
        letters.elsewhere?.[letter] ??
        place("A", "Z", letters.upper) ??
        place("a", "z", letters.lower) ??
        place("0", "9", letters.digits) ??
        place("Α", "Ω", letters.greek?.[0]) ??
        place("α", "ω", letters.greek?.[1]) ??
        letter
      );
    })
    .join("");
}

function rename(element: Element, name: string): Element {
  const renamed = element.ownerDocument.createElementNS(element.namespaceURI, name);
  renamed.append(...element.childNodes);
  element.replaceWith(renamed);
  return renamed;
}

/** Ne garde que des éléments de formule connus, et corrige ce que KaTeX écrit mal pour les navigateurs. */
export function tidy(markup: string): string {
  // Un document à part : rien ne s'y exécute, aucune image ne s'y charge.
  const math = new DOMParser().parseFromString(markup, "text/html").querySelector("math");
  if (!math) {
    return "";
  }
  math.querySelectorAll("annotation").forEach((source) => source.remove());
  for (const element of [math, ...math.querySelectorAll("*")]) {
    if (!ELEMENTS.has(element.localName)) {
      element.replaceWith(...element.childNodes);
      continue;
    }
    const form = element.getAttribute("mathvariant");
    if (form && form !== "normal") {
      if (/^m[in]$/.test(element.localName)) {
        element.textContent = inItsForm(element.textContent ?? "", form);
      }
      element.removeAttribute("mathvariant");
    }
    for (const { name } of [...element.attributes]) {
      if (!ATTRIBUTES.has(name)) {
        element.removeAttribute(name);
      }
    }
  }
  // Un signe ou une lettre ne contient que du texte : « argmin » garde ainsi sa lettre dessous.
  for (const element of [...math.querySelectorAll("mi, mo")].reverse()) {
    if (element.firstElementChild) {
      rename(element, "mrow");
    }
  }
  // KaTeX détache les accents. « Précision » redevient un mot entier.
  for (const accented of math.querySelectorAll("mover[accent]")) {
    const [letter, accent] = accented.children;
    const combined = letter?.localName === "mtext" && ACCENTS[accent?.textContent ?? ""];
    if (combined) {
      letter.textContent = `${letter.textContent}${combined}`.normalize("NFC");
      accented.replaceWith(letter);
    }
  }
  for (const text of math.querySelectorAll("mtext")) {
    while (text.nextElementSibling?.localName === "mtext") {
      text.textContent += text.nextElementSibling.textContent;
      text.nextElementSibling.remove();
    }
  }
  return math.outerHTML;
}

const known = new Map<string, string | null>();

function calculate(latex: string, displayMode: boolean): string | null {
  const key = `${displayMode}${latex}`;
  let result = known.get(key);
  if (result === undefined) {
    try {
      result = latex.trim() ? tidy(katex.renderToString(latex, { output: "mathml", displayMode, throwOnError: true, strict: "ignore", trust: false })) : null;
    } catch {
      result = null;
    }
    known.set(key, result);
  }
  return result;
}

/** Une formule écrite dans une phrase, ou rien si elle n'est pas juste. */
export const inlineFormula = (latex: string): string | null => calculate(latex, false);

const SIGNS = "=+-−/·×≈≤≥≠→±";
const SIGN_COMMANDS = /^\\(?:cdot|times|approx|leq?|geq?|neq?|to|rightarrow|pm)$/;
const TOKENS = /\\(?:begin|end)\s*\{[^{}]*\}|\\[a-zA-Z]+|\\.|\s+|[^\\]/gsu;
const BRACES: [RegExp, RegExp] = [/^(?:\{|\\left|\\begin.*)$/s, /^(?:\}|\\right|\\end.*)$/s];
const PARENTHESES: [RegExp, RegExp] = [/^(?:\(|\\\{|\\langle|\\lfloor|\\lceil)$/, /^(?:\)|\\\}|\\rangle|\\rfloor|\\rceil)$/];

/** Coupe une formule à ses signes, hors des accolades et des parenthèses. Rien si une parenthèse ne se ferme pas. */
function cut(latex: string, pairs: [RegExp, RegExp][], bars: boolean): { latex: string; operator: boolean }[] | null {
  const pieces: { latex: string; operator: boolean }[] = [];
  let depth = 0;
  let inBars = false;
  let piece = "";
  let before = "";
  for (const [token] of latex.matchAll(TOKENS)) {
    // Après « ^ » ou « _ », un signe est un exposant ou un indice. « \left( » n'ouvre qu'une fois.
    const attached = /^(?:[\^_]|\\left|\\right)$/.test(before);
    const isSign = !attached && !depth && !inBars && (SIGNS.includes(token) || SIGN_COMMANDS.test(token));
    if (!attached) {
      depth += pairs.some(([opens]) => opens.test(token)) ? 1 : pairs.some(([, closes]) => closes.test(token)) ? -1 : 0;
      if (bars && !depth && token === "|") {
        inBars = !inBars;
      }
    }
    // Un signe au début d'un terme en fait partie : « = −x ».
    if (isSign && piece.trim()) {
      pieces.push({ latex: piece.trim(), operator: false }, { latex: token, operator: true });
      piece = "";
    } else {
      piece += token;
    }
    before = token.trim() || before;
  }
  if (depth || inBars) {
    return null;
  }
  return piece.trim() ? [...pieces, { latex: piece.trim(), operator: false }] : pieces;
}

/** Les termes d'une formule, ou rien si elle n'est pas juste. Les mots gardent leur place. */
export function formulaTerms(latex: string, labels: string[]): Term[] | null {
  const whole = calculate(latex, true);
  if (!whole) {
    return null;
  }
  const pieces =
    cut(latex, [BRACES, PARENTHESES], true) ?? cut(latex, [BRACES, PARENTHESES], false) ?? cut(latex, [BRACES], false) ?? [];
  const terms = pieces.map(({ latex: part, operator }, i) => ({
    mathml: calculate(part, true)?.replace(/<mo(?=[ >])/, operator ? '<mo lspace="0em" rspace="0em"' : "<mo") ?? "",
    label: operator ? "" : (labels[i] ?? ""),
    operator,
  }));
  // Un morceau qui ne se lit pas seul : la formule reste entière.
  return terms.length && terms.every(({ mathml }) => mathml) ? terms : [{ mathml: whole, label: labels[0] ?? "", operator: false }];
}

/** Pourquoi une formule ne se dessine pas. */
export function explainFormula(latex: string): string {
  const count = (brace: RegExp) => latex.replace(/\\[\\{}]/g, "").match(brace)?.length ?? 0;
  return count(/\{/g) > count(/\}/g)
    ? "Il manque la fin de la formule\u00a0: une accolade } n’est pas fermée."
    : "Cette formule n’est pas reconnue. La dernière version juste reste affichée.";
}

/** Les boutons de symboles, et ce qu'ils écrivent. */
export const SYMBOLS: [string, string, string][] = [
  ["a/b", "\\frac{a}{b}", "a/b, fraction"],
  ["√", "\\sqrt{x}", "Racine carrée"],
  ["x²", "^{2}", "x², exposant"],
  ["xᵢ", "_{i}", "xᵢ, indice"],
  ["∑", "\\sum_{i=1}^{n}", "Somme"],
  ["∫", "\\int_{a}^{b}", "Intégrale"],
  ["∇", "\\nabla", "Gradient"],
  ["∂", "\\partial", "Dérivée partielle"],
  ["·", "\\cdot", "Multiplié par"],
  ["≤", "\\leq", "Inférieur ou égal à"],
  ["≈", "\\approx", "Environ égal à"],
  ["α", "\\alpha", "Alpha"],
  ["β", "\\beta", "Bêta"],
  ["θ", "\\theta", "Thêta"],
  ["σ", "\\sigma", "Sigma"],
  ["η", "\\eta", "Êta"],
  ["ρ", "\\rho", "Rhô"],
  ["ŷ", "\\hat{y}", "Valeur prédite"],
];

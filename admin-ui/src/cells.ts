import type { BlockOf } from "./articles";

/** Des cellules copiées depuis un tableur, pour un tableau ou un graphique. */

/** Plusieurs cases, ou plusieurs lignes : ce n'est pas un simple mot collé. */
export const isGrid = (text: string) => /[\t\n]/.test(text.replace(/\r/g, "").replace(/\n+$/, ""));

export function readCells(text: string): string[][] {
  return text
    .replace(/\r/g, "")
    .replace(/\n+$/, "")
    .split("\n")
    .map((line) => line.split("\t").map((cell) => cell.replace(/^"(.*)"$/s, "$1").replaceAll('""', '"').trim()));
}

/** « 2,08 », « 1 200 » ou « −3 » : un nombre écrit en français ou en anglais. */
export function readNumber(text: string): number | null {
  const digits = text.replace(/[\s\u00a0\u202f]/g, "").replace("−", "-").replace(",", ".").replace(/%$/, "");
  const number = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(digits) ? Number(digits) : NaN;
  return Number.isFinite(number) ? number : null;
}

export const writeNumber = (value: number | null) => (value === null ? "" : String(value).replace(".", ",").replace("-", "−"));

/** Colle des cellules à partir d'une case. Le tableau grandit autant qu'il le faut. */
export function pasteCells(rows: string[][], text: string, row: number, column: number): string[][] {
  const pasted = readCells(text);
  const height = Math.max(rows.length, row + pasted.length);
  const width = Math.max(rows[0]!.length, column + Math.max(...pasted.map((line) => line.length)));
  return Array.from({ length: height }, (_, i) =>
    Array.from({ length: width }, (_, j) => pasted[i - row]?.[j - column] ?? rows[i]?.[j] ?? ""),
  );
}

const MOST_CURVES = 3;
type Values = Pick<BlockOf<"CHART">, "axis" | "marks" | "curves" | "key">;

const transpose = (cells: string[][]) => cells[0]!.map((_, i) => cells.map((line) => line[i] ?? ""));
const isWord = (cell: string | undefined) => Boolean(cell) && readNumber(cell!) === null;

/** 0, 1, 2, 3 ou 10, 20, 30 : des repères qui avancent d'un pas égal. */
function isEven(cells: string[]): boolean {
  const steps = cells.map(readNumber);
  return cells.length > 2 && steps.every((value, i) => value !== null && (i < 2 || Math.abs(value - 2 * steps[i - 1]! + steps[i - 2]!) < 1e-9)) && steps[0] !== steps[1];
}

/**
 * Fait un graphique de cellules collées, avec ou sans leurs titres. Une ligne par courbe, ou une colonne : le sens le plus long
 * porte les repères.
 */
export function pasteChart(known: Values, text: string): Values & { tooMany: boolean } {
  let cells = readCells(text);
  const width = Math.max(...cells.map((line) => line.length));
  cells = cells.map((line) => Array.from({ length: width }, (_, i) => line[i] ?? ""));
  if (cells.length > width) {
    cells = transpose(cells);
  }
  // Maintenant, une ligne par courbe. Une colonne de noms, puis une ligne de repères.
  const hasNames = cells.some((line) => isWord(line[0]));
  const first = cells[0]!.slice(hasNames ? 1 : 0);
  const hasMarks = cells.length > 1 && (first.some(isWord) || isEven(first));
  const body = (hasMarks ? cells.slice(1) : cells).map((line) => ({ name: hasNames ? line[0]! : "", values: line.slice(hasNames ? 1 : 0).map(readNumber) }));
  const curves = body.filter(({ values }) => values.some((value) => value !== null));
  const count = curves[0]?.values.length ?? 0;
  if (!curves.length) {
    return { ...known, tooMany: false };
  }
  return {
    axis: hasMarks && hasNames ? cells[0]![0]! || known.axis : known.axis,
    marks: hasMarks ? first : Array.from({ length: count }, (_, i) => known.marks[i] ?? String(i + 1)),
    curves: curves.slice(0, MOST_CURVES).map(({ name, values }, i) => ({ name: name || (known.curves[i]?.name ?? `Courbe ${i + 1}`), values })),
    key: Math.min(known.key, Math.min(curves.length, MOST_CURVES) - 1),
    tooMany: curves.length > MOST_CURVES,
  };
}

/** Des nombres s'alignent à droite, comme sur le site. */
const NUMBER = /^[<>≈~]?\s?[-+−]?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?(?:[\s\u00a0\u202f]?(?:%|[€$£]|\p{L}{1,3}))?$/u;
export function isNumberColumn(rows: string[][], column: number): boolean {
  const written = rows.slice(1).map((row) => (row[column] ?? "").trim()).filter(Boolean);
  return written.length > 0 && written.every((cell) => NUMBER.test(cell));
}

import type { MissingText } from "./api";
import type { Status } from "./projects";

/** Un élément d'un article, tel que le serveur le garde. Les champs « html » portent les mises en forme de la barre, et rien d'autre. */
export type Block =
  | { kind: "PARAGRAPH"; html: string }
  | { kind: "HEADING" | "SUBHEADING"; text: string }
  | { kind: "LIST"; numbered: boolean; items: string[] }
  | { kind: "QUOTE"; html: string; author: string }
  | { kind: "PICTURES"; pictures: Picture[]; caption: string }
  | { kind: "FORMULA"; latex: string; terms: Term[]; key: number; spoken: string }
  | { kind: "CHART"; title: string; axis: string; marks: string[]; curves: Curve[]; key: number; caption: string; spoken: string }
  | { kind: "TABLE"; rows: string[][]; caption: string }
  | { kind: "CODE"; language: string; text: string }
  | { kind: "TAKEAWAYS"; items: string[] };

export type BlockOf<K extends Block["kind"]> = Extract<Block, { kind: K }>;

export interface Picture {
  image: string | null;
  name: string;
  value: string;
}

/** Un terme d'une formule, ou un signe entre deux termes. */
export interface Term {
  mathml: string;
  label: string;
  operator: boolean;
}

export interface Curve {
  name: string;
  values: (number | null)[];
}

export interface ArticleContent {
  title: string;
  phrase: string;
  tags: string[];
  cover: string | null;
  blocks: Block[];
}

export interface Article {
  id: string;
  version: number;
  status: Status;
  online: boolean;
  content: ArticleContent;
  addresses: { french: string; english: string };
  /** R-07 : son temps de lecture. */
  minutes: number;
  missing: MissingText[];
}

/** Une étiquette du blog, en français comme les articles. */
export interface Tag {
  id: string;
  name: string;
  drawing: string;
}

export const newArticle = (): ArticleContent => ({ title: "", phrase: "", tags: [], cover: null, blocks: [] });

export const UNTITLED = "Article sans titre";

const NAMES: Record<string, string> = {
  cover: "Image de couverture",
  "cover.description": "Description de l’image de couverture",
  title: "Titre",
  phrase: "Phrase de présentation",
  tags: "Une étiquette",
  text: "Le texte",
};

/** Le nom d'un oubli dans la liste de ce qui manque. */
export function missingName(field: string, blocks: Block[]): string {
  const [, index, part] = field.split(".");
  switch (part) {
    case "spoken":
      return blocks[Number(index)]?.kind === "CHART" ? "Ce que montre le graphique" : "La formule en toutes lettres";
    case "pictures":
      return "Une image à choisir";
    case "description":
      return NAMES[field] ?? "Description d’une image";
    default:
      return NAMES[field] ?? field;
  }
}

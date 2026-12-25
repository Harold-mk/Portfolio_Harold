import type { MissingText } from "./api";

/** Un texte dans les deux langues. */
export interface Text {
  fr: string;
  en: string;
}

export type Language = keyof Text;

export interface Step {
  title: Text;
  text: Text;
  formula: string;
}

export interface Measure {
  value: Text;
  label: Text;
}

export interface View {
  image: string;
  caption: Text;
  description: Text;
}

export interface ProjectContent {
  title: Text;
  phrase: Text;
  categories: string[];
  /** « 2026-10 » */
  month: string;
  duration: Text;
  role: Text;
  part: Text;
  technologies: string;
  demo: string;
  code: string;
  image: string | null;
  problem: Text;
  steps: Step[];
  solution: Text;
  measures: Measure[];
  views: View[];
}

export type Status = "DRAFT" | "ONLINE" | "CHANGED";

export interface Project {
  id: string;
  version: number;
  status: Status;
  online: boolean;
  content: ProjectContent;
  homePlace: number;
  addresses: { french: string; english: string };
  missing: MissingText[];
}

export interface Category {
  id: string;
  name: Text;
  formula: string;
  drawing: string;
}

export const emptyText = (): Text => ({ fr: "", en: "" });
export const emptyStep = (): Step => ({ title: emptyText(), text: emptyText(), formula: "" });
export const emptyMeasure = (): Measure => ({ value: emptyText(), label: emptyText() });

/** Un nouveau projet commence au mois en cours, avec une étape vide. */
export function newProject(today = new Date()): ProjectContent {
  return {
    title: emptyText(),
    phrase: emptyText(),
    categories: [],
    month: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`,
    duration: emptyText(),
    role: emptyText(),
    part: emptyText(),
    technologies: "",
    demo: "",
    code: "",
    image: null,
    problem: emptyText(),
    steps: [emptyStep()],
    solution: emptyText(),
    measures: [],
    views: [],
  };
}

const NAMES: Record<string, string> = {
  image: "Description de l’image principale",
  title: "Titre",
  phrase: "Phrase de présentation",
  categories: "Une catégorie",
  month: "Mois",
  duration: "Durée",
  role: "Rôle",
  part: "Ma part",
  demo: "Démo, une adresse en https://",
  code: "Code, une adresse en https://",
  problem: "Le problème",
  solution: "La solution",
};

const NUMBERED: Record<string, (number: number) => string> = {
  "steps.title": (number) => `Titre de l’étape ${number}`,
  "steps.text": (number) => `Texte de l’étape ${number}`,
  "measures.value": (number) => `Chiffre ${number}`,
  "measures.label": (number) => `Ce que mesure le chiffre ${number}`,
  "views.caption": (number) => `Légende de l’image ${number}`,
  "views.description": (number) => `Description de l’image ${number}`,
};

/** Le nom d'un champ dans la liste de ce qui manque. */
export function fieldName(field: string): string {
  const [list, index, part] = field.split(".");
  return NAMES[field] ?? NUMBERED[`${list}.${part}`]?.(Number(index) + 1) ?? field;
}

import type { MissingText } from "./api";
import type { Emphasis } from "./editing";
import type { Text } from "./projects";

export type PageId = "HOME" | "ABOUT" | "WORK" | "BLOG" | "CONTACT";
export type PageStatus = "TO_WRITE" | "TO_TRANSLATE" | "CHANGED" | "ONLINE";

export interface PageContent {
  /** Un texte par champ, par exemple « top.title ». */
  texts: Record<string, Text>;
  searchShown: boolean;
}

export interface Page {
  id: PageId;
  version: number;
  status: PageStatus;
  content: PageContent;
  missing: MissingText[];
}

interface Field {
  name: string;
  label: string;
  /** Un texte de plusieurs paragraphes. */
  long?: boolean;
  /** Harold y choisit des mots à surligner, ou à mettre en gras. */
  emphasis?: Emphasis;
  placeholder?: string;
}

interface Group {
  name: string;
  fields: Field[];
  /** La recherche en cours, que Harold peut masquer. */
  search?: boolean;
}

interface Description {
  name: string;
  /** Son adresse dans l'administration. */
  path: string;
  groups: Group[];
  /** La page est construite : elle a un aperçu. Celui du blog et du contact viendra avec leur page. */
  built?: boolean;
}

const TOP: Group = {
  name: "Haut de la page",
  fields: [
    { name: "top.title", label: "Titre" },
    { name: "top.phrase", label: "Phrase" },
  ],
};
const GOOGLE: Group = {
  name: "Dans Google",
  fields: [
    { name: "google.title", label: "Titre" },
    { name: "google.description", label: "Description" },
  ],
};

const UNUSED = "Une ligne vide ne paraît pas sur le site";

/** Les pages dont Harold écrit les textes, dans l'ordre du menu du site. */
export const PAGES: Record<PageId, Description> = {
  HOME: {
    name: "Accueil",
    path: "/pages/accueil",
    built: true,
    groups: [
      { name: TOP.name, fields: TOP.fields.map((field) => (field.name === "top.phrase" ? { ...field, emphasis: "HIGHLIGHT" } : field)) },
      { name: "Recherche en cours", fields: [{ name: "search.phrase", label: "Phrase", emphasis: "BOLD" }], search: true },
      { name: "Mon projet", fields: [{ name: "goal.text", label: "Texte", emphasis: "HIGHLIGHT" }] },
      GOOGLE,
    ],
  },
  ABOUT: {
    name: "À propos",
    path: "/pages/a-propos",
    built: true,
    groups: [
      TOP,
      { name: "Mon histoire", fields: [{ name: "story.text", label: "Texte", long: true }] },
      {
        name: "Ce à quoi je tiens",
        fields: [
          { name: "values.rigour", label: "Rigueur" },
          { name: "values.excellence", label: "Exigence" },
          { name: "values.sharing", label: "Transmission" },
          { name: "values.curiosity", label: "Curiosité" },
        ],
      },
      {
        name: "Ma recherche",
        fields: [
          { name: "search.internship.value", label: "Stage", placeholder: UNUSED },
          { name: "search.internship.detail", label: "Détail du stage" },
          { name: "search.apprenticeship.value", label: "Alternance", placeholder: UNUSED },
          { name: "search.apprenticeship.detail", label: "Détail de l’alternance" },
          { name: "search.sectors.value", label: "Secteurs", placeholder: UNUSED },
          { name: "search.sectors.detail", label: "Détail des secteurs" },
        ],
      },
      GOOGLE,
    ],
  },
  WORK: { name: "Réalisations", path: "/pages/realisations", built: true, groups: [TOP, GOOGLE] },
  BLOG: { name: "Blog", path: "/pages/blog", groups: [TOP, GOOGLE] },
  CONTACT: { name: "Contact", path: "/pages/contact", groups: [TOP, GOOGLE] },
};

export const pageAt = (path: string) => (Object.keys(PAGES) as PageId[]).find((id) => PAGES[id].path === path);

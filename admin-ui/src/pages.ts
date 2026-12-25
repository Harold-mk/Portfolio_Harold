import type { MissingText } from "./api";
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

/** Les pages dont Harold écrit les textes, dans l'ordre du menu du site. */
export const PAGES: Record<PageId, Description> = {
  HOME: {
    name: "Accueil",
    path: "/pages/accueil",
    groups: [
      TOP,
      { name: "Recherche en cours", fields: [{ name: "search.phrase", label: "Phrase" }], search: true },
      { name: "Mon projet", fields: [{ name: "goal.text", label: "Texte" }] },
      GOOGLE,
    ],
  },
  ABOUT: {
    name: "À propos",
    path: "/pages/a-propos",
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
      GOOGLE,
    ],
  },
  WORK: { name: "Réalisations", path: "/pages/realisations", groups: [TOP, GOOGLE] },
  BLOG: { name: "Blog", path: "/pages/blog", groups: [TOP, GOOGLE] },
  CONTACT: { name: "Contact", path: "/pages/contact", groups: [TOP, GOOGLE] },
};

export const pageAt = (path: string) => (Object.keys(PAGES) as PageId[]).find((id) => PAGES[id].path === path);

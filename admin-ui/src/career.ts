import { type Text, emptyText } from "./projects";
import { MONTHS, capitalized, monthAndYear } from "./texts";

export interface Skill {
  id: string;
  name: Text;
  projects: string[];
  /** L'article qui l'explique, ouvert par « Mes connaissances ». */
  article: string | null;
  /** R-21 : elle est reliée à un projet en ligne. */
  used: boolean;
}

export interface Domain {
  id: string;
  name: Text;
  /** Écrite à la main en face du domaine, sur l'accueil. */
  formula: string;
  skills: Skill[];
}

export type Kind = "INTERNSHIP" | "HACKATHON" | "EDUCATION";

export interface Milestone {
  id: string | null;
  kind: Kind;
  title: Text;
  description: Text;
  organisation: string;
  city: string;
  /** « 2026-05 » */
  start: string;
  /** Rien si c'est en cours. */
  end: string;
  online: boolean;
}

export const KINDS: Record<Kind, string> = { INTERNSHIP: "Stage", HACKATHON: "Hackathon", EDUCATION: "Formation" };

export const newMilestone = (kind: Kind): Milestone => ({
  id: null,
  kind,
  title: emptyText(),
  description: emptyText(),
  organisation: "",
  city: "",
  start: "",
  end: "",
  online: false,
});

/** « Mai à août 2026 », « Depuis septembre 2026 » ou « Novembre 2025 ». */
export function period({ kind, start, end }: Milestone): string {
  if (!start) {
    return "Dates à saisir";
  }
  if (kind === "HACKATHON" || start === end) {
    return capitalized(monthAndYear(start));
  }
  if (!end) {
    return `Depuis ${monthAndYear(start)}`;
  }
  const [year, month] = start.split("-");
  const from = end.startsWith(`${year}-`) ? MONTHS[Number(month) - 1]! : monthAndYear(start);
  return capitalized(`${from} à ${monthAndYear(end)}`);
}

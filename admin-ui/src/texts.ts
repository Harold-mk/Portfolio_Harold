import { type Problem, Refusal } from "./api";

/** « 14 h 05 », sans coupure en fin de ligne. */
export function time(date: Date): string {
  return `${date.getHours()}\u00a0h\u00a0${String(date.getMinutes()).padStart(2, "0")}`;
}

/** « 21 décembre », avec l'année si ce n'est pas celle en cours. */
export function day(isoDate: string): string {
  const date = new Date(isoDate);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const text = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
  return text.replace(/^1 /, "1er ");
}

/** « 20 décembre 2026 », sans coupure en fin de ligne. */
export function fullDay(isoDate: string): string {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(isoDate)).replaceAll(" ", "\u00a0");
}

export const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « octobre 2026 », à partir de « 2026-10 ». */
export function monthAndYear(value: string): string {
  const [year, month] = value.split("-");
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : "";
}

/** « Titre », avec ses espaces insécables. */
export const quoted = (text: string) => `«\u00a0${text}\u00a0»`;

export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** « 85 Ko » ou « 1,9 Mo ». */
export function size(bytes: number): string {
  const megabytes = bytes / 1024 / 1024;
  return megabytes < 1
    ? `${Math.max(1, Math.round(bytes / 1024))}\u00a0Ko`
    : `${megabytes.toLocaleString("fr-FR", { maximumFractionDigits: megabytes < 10 ? 1 : 0 })}\u00a0Mo`;
}

function attempts(count: number | undefined): string {
  if (count === undefined) {
    return "";
  }
  return ` Il reste ${count} essai${count > 1 ? "s" : ""}.`;
}

/** La phrase qui explique un refus : ce qui s'est passé, puis ce qu'il faut faire. */
export function explain({ problem, remaining, missing }: Problem): string {
  switch (problem) {
    case "CREDENTIALS":
      return `L’e-mail ou le mot de passe est faux.${attempts(remaining)}`;
    case "CLOSED":
      return "L’administration est fermée. Elle se rouvre avec un nouveau lien d’accès, créé sur le serveur.";
    case "PASSWORD":
      return `Le mot de passe est faux.${attempts(remaining)}`;
    case "WRONG_CODE":
      return `Ce code ne correspond pas.${attempts(remaining)}`;
    case "USED_CODE":
      return `Ce code a déjà servi. Attendez le suivant.${attempts(remaining)}`;
    case "TOO_SHORT":
      return `Il faut 15 caractères au moins. Il en manque ${missing}.`;
    case "STOLEN":
      return "Ce mot de passe figure parmi des mots de passe volés. Choisissez-en un autre.";
    case "EMAIL_INCOMPLETE":
      return "Il manque une partie de l’e-mail.";
    case "CONFIRMATION":
      return "La confirmation a expiré. Fermez cette boîte et recommencez.";
    case "GONE":
      return "Ce contenu n’existe plus. Rechargez la page.";
    case "TOO_LONG":
      return "Ce texte est trop long.";
    case "NOT_AN_EMAIL":
      return "Cette adresse e-mail n’est pas complète.";
    case "NOT_A_LINK":
      return "Cette adresse doit commencer par https://.";
    case "NETWORK":
      return "Le site ne répond pas. Vérifiez votre connexion, puis réessayez.";
    default:
      return "Une erreur est survenue. Réessayez.";
  }
}

/** Pourquoi un fichier est refusé. */
export function explainFile(failure: unknown, name: string, cvStays?: boolean): string {
  const { problem, count = 0 } = failure instanceof Refusal ? failure.details : { problem: "SERVER" };
  const stays = cvStays ? " Le CV actuel reste sur le site." : "";
  switch (problem) {
    case "TOO_HEAVY":
      return cvStays === undefined ? `Elle pèse ${size(count)}. La limite est de 10\u00a0Mo.` : `Il pèse ${size(count)}. La limite est de 10\u00a0Mo.${stays}`;
    case "TOO_MANY_PIXELS":
      return `Elle compte ${Math.ceil(count / 1e6)}\u00a0millions de pixels. La limite est de 40\u00a0millions.`;
    case "NOT_AN_IMAGE":
      return /\.(jpe?g|png|webp)$/i.test(name)
        ? "Ce n’est pas une image, malgré son nom."
        : "Ce format est refusé. Enregistrez-la en JPG, PNG ou WebP.";
    case "BROKEN_IMAGE":
      return "Cette image est abîmée. Enregistrez-la de nouveau, puis réessayez.";
    case "NOT_A_PDF":
      return `${name} est refusé\u00a0: ce n’est pas un PDF lisible.${stays}`;
    case "LOCKED_PDF":
      return `${name} est refusé\u00a0: il est protégé par un mot de passe.${stays}`;
    case "PDF_WITH_SCRIPT":
      return `${name} est refusé\u00a0: il contient un script. Exportez-le de nouveau en PDF, sans formulaire ni pièce jointe.${stays}`;
    case "PDF_WITH_FILE":
      return `${name} est refusé\u00a0: il contient un fichier caché. Exportez-le de nouveau en PDF, sans formulaire ni pièce jointe.${stays}`;
    default:
      return explain({ problem });
  }
}

/** Ce qui manque à un texte pour aller sur le site. */
export const MISSING = { FRENCH: "Ce champ est vide.", ENGLISH: "Il manque l’anglais." };

export const REQUIRED_CODE = "Le code compte six chiffres.";
export const REQUIRED_BACKUP_CODE = "Un code de secours compte huit signes.";
export const REQUIRED_CREDENTIALS = "Écrivez l’e-mail et le mot de passe.";
export const REQUIRED_PASSWORD = "Écrivez le mot de passe."; // Un texte, pas un secret. betterleaks:allow

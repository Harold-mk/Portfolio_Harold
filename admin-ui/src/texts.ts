import type { Problem } from "./api";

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
    case "NETWORK":
      return "Le site ne répond pas. Vérifiez votre connexion, puis réessayez.";
    default:
      return "Une erreur est survenue. Réessayez.";
  }
}

export const REQUIRED_CODE = "Le code compte six chiffres.";
export const REQUIRED_BACKUP_CODE = "Un code de secours compte huit signes.";
export const REQUIRED_CREDENTIALS = "Écrivez l’e-mail et le mot de passe.";
export const REQUIRED_PASSWORD = "Écrivez le mot de passe."; // Un texte, pas un secret. betterleaks:allow

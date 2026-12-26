import { get, post } from "./api";

export type MessageStatus = "UNREAD" | "READ" | "ANSWERED";

export interface MessageRow {
  id: string;
  name: string;
  company: string;
  subject: string;
  receivedAt: string;
  status: MessageStatus;
}

export interface Message extends MessageRow {
  eraseAt: string;
  language: "fr" | "en";
  email: string;
  body: string;
  archived: boolean;
}

export const openMessage = (id: string) => post<Message>(`/api/messages/${id}/open`);
export const unreadMessages = async () => (await get<{ count: number }>("/api/messages/unread")).count;

/** « Une alternance, Nordalia Conseil » */
export const purpose = ({ subject, company }: MessageRow) => (company ? `${subject}, ${company}` : subject);

/** « CV » pour Claire Vasseur. Un nom sans lettre n'en a pas. */
export function initials(name: string): string {
  const letters = name.split(/\s+/).flatMap((word) => word.match(/[\p{L}\p{N}]/u) ?? []);
  return letters.slice(0, 2).join("").toUpperCase();
}

const DAY = 24 * 60 * 60 * 1000;

/** « Hier », puis le jour. L'heure se lit dans le message. */
export function shortDay(isoDate: string, now = new Date()): string {
  const date = new Date(isoDate);
  const midnight = (moment: Date) => new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();
  // Un jour de changement d'heure compte 23 ou 25 heures : l'arrondi donne quand même un jour.
  const days = Math.round((midnight(now) - midnight(date)) / DAY);
  if (days === 0 || days === 1) {
    return days ? "Hier" : "Aujourd’hui";
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

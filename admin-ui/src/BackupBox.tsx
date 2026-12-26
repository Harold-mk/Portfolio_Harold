import type { ReactNode } from "react";
import { Dialog } from "./Dialog";
import { ToDo } from "./parts";
import { day, time } from "./texts";
import { shortDay } from "./messages";

export interface Backup {
  /** La dernière copie réussie, ou rien avant la première. */
  finishedAt: string | null;
  weight: number;
  missed: boolean;
}

/** « aujourd’hui à 3 h 31 », « hier à 3 h 31 » ou « le 24 décembre à 3 h 31 ». */
function moment(isoDate: string): string {
  const near = shortDay(isoDate);
  return `${near === "Aujourd’hui" || near === "Hier" ? near.toLowerCase() : `le ${day(isoDate)}`} à ${time(new Date(isoDate))}`;
}

/** Les 10 Go de Cloudflare se comptent en milliers : le poids d'une copie aussi. */
function weight(bytes: number): string {
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))}\u00a0Ko` : `${Math.round(bytes / 1e6)}\u00a0Mo`;
}

/** Ce que montre la ligne de Réglages, sans l'ouvrir. */
export function backupState({ finishedAt, missed }: Backup): ReactNode {
  if (missed) {
    return <ToDo>Manquée</ToDo>;
  }
  if (!finishedAt) {
    return <span className="ad-etat ad-etat--brouillon">À faire</span>;
  }
  const text = moment(finishedAt);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Réglages, Sauvegarde : la dernière copie, ce qu'elle contient et combien de temps elle est gardée. */
export function BackupBox({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const { finishedAt, missed } = backup;
  return (
    <Dialog title="Sauvegarde" onClose={onClose}>
      <p>{missed ? late(finishedAt) : finishedAt ? done(finishedAt, backup.weight) : "Aucune copie n’est encore faite. La première part dès que votre clé est créée."}</p>
      <p>{"Une copie part chaque nuit. Chacune est gardée 30\u00a0jours, et ne s’ouvre qu’avec votre clé."}</p>
      <div className="ad-actions">
        <button type="button" className="ad-bouton" onClick={onClose}>
          Fermer
        </button>
      </div>
    </Dialog>
  );
}

function late(finishedAt: string | null): string {
  return `${finishedAt ? `Aucune copie n’a réussi depuis le ${day(finishedAt)} à ${time(new Date(finishedAt))}.` : "Aucune copie n’a encore réussi."} Le site fonctionne. Un e-mail vous prévient chaque jour jusqu’à la prochaine copie.`;
}

function done(finishedAt: string, bytes: number): string {
  // « d’aujourd’hui », « d’hier » ou « du 24 décembre ».
  const date = moment(finishedAt).replace(/^le /, "du ").replace(/^(aujourd|hier)/, "d’$1");
  return `La dernière copie date ${date} et pèse ${weight(bytes)}. Elle contient les textes, les messages, les images, le CV et les visites.`;
}

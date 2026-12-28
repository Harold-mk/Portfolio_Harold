import type { Alert } from "./zap.ts";

interface Reason {
  alert: string;
  /** Seulement les alertes que cette raison explique : la même alerte ailleurs fait échouer l'examen. */
  covers: (alert: Alert) => boolean;
  why: string;
}

const path = ({ url }: Alert) => new URL(url).pathname;

/** Le navigateur ne lit jamais une telle réponse comme une page, même si elle contient du code. */
const isData = ({ answer }: Alert) => /^content-type: application\/json/im.test(answer) && /^x-content-type-options: nosniff/im.test(answer);

/** Les alertes graves ou moyennes écartées, chacune avec sa raison. */
export const reasons: Reason[] = [
  {
    alert: "Absence of Anti-CSRF Tokens",
    covers: (alert) => /^\/(fr|en)\/contact$/.test(path(alert)),
    why: "Le formulaire de contact n'ouvre aucune session et n'utilise aucun droit du visiteur : un autre site n'y gagnerait rien. Il porte sa propre marque, signée par le site (SEC-11), que ZAP ne reconnaît pas.",
  },
  {
    alert: "Path Traversal",
    covers: (alert) => /^[\w-]+$/.test(alert.attack) && path(alert).endsWith(`/${alert.attack}`),
    why: "ZAP a seulement recopié le dernier mot de l'adresse ailleurs dans la demande, et le site a répondu comme avant. Ce mot n'a ni point ni barre : il ne mène à aucun autre dossier. L'administration répond par la même page à toutes ses adresses, et un identifiant inconnu est ignoré.",
  },
  ...["Cross Site Scripting (Reflected)", "Cross Site Scripting (Persistent)"].map((alert) => ({
    alert,
    covers: (found: Alert) => path(found).startsWith("/api/") && isData(found),
    why: "L'administration a rendu le texte envoyé dans une donnée, pas dans une page : le navigateur n'y exécute rien. Là où ce texte s'affiche, des essais vérifient qu'il reste du texte (SEC-07).",
  })),
];

export const explained = (alert: Alert): string | undefined => reasons.find((reason) => reason.alert === alert.alert && reason.covers(alert))?.why;

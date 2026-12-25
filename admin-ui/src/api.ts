/** Échanges avec le serveur. Chaque action renvoie le jeton de la session (SEC-09). */

export type Step = "SIGNED_OUT" | "CODE" | "ACCESS_LINK" | "SIGNED_IN";
export type Closing = "INACTIVITY" | "TOO_LONG" | "ACCESS_CHANGED";

export interface Session {
  step: Step;
  token: string;
  /** Pourquoi la session vient de se fermer. */
  closing: Closing | null;
  /** Secondes avant la fermeture pour inactivité, puis après 12 heures. */
  inactiveIn: number | null;
  endsIn: number | null;
}

export interface MissingText {
  /** Par exemple « steps.0.title ». */
  field: string;
  language: "FRENCH" | "ENGLISH";
}

export interface Problem {
  problem: string;
  remaining?: number;
  missing?: number;
  until?: string;
  /** Poids en octets ou nombre de pixels d'un fichier refusé. */
  count?: number;
  /** Contenus qui empêchent une suppression. */
  uses?: string[];
  /** Champs vides ou non traduits, qui empêchent une mise en ligne. */
  fields?: MissingText[];
  /** Heure de l'enregistrement fait sur un autre appareil. */
  changedAt?: string;
}

/** Une demande refusée, avec la raison donnée par le serveur. */
export class Refusal extends Error {
  readonly details: Problem;

  constructor(details: Problem) {
    super(details.problem);
    this.details = details;
  }
}

let token = "";
let onSessionLost = () => {};

/** Appelé quand le serveur répond que la session est fermée. */
export function whenSessionIsLost(action: () => void): void {
  onSessionLost = action;
}

/** Relit la session et met à jour l'écran. */
export function refreshSession(): void {
  onSessionLost();
}

async function request(path: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(path, { ...options, credentials: "same-origin" });
  } catch {
    throw new Refusal({ problem: "NETWORK" });
  }
}

async function problemOf(response: Response): Promise<Problem> {
  try {
    return (await response.json()) as Problem;
  } catch {
    return { problem: "SERVER" };
  }
}

/** L'état de la session. Le demander ne la prolonge pas. */
export async function loadSession(): Promise<Session> {
  const response = await request("/api/session", {});
  if (!response.ok) {
    throw new Refusal({ problem: "SERVER" });
  }
  const session = (await response.json()) as Session;
  token = session.token;
  return session;
}

async function send<T>(path: string, options: RequestInit): Promise<T> {
  const response = await request(path, options);
  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T;
  }
  const problem = await problemOf(response);
  if (response.status === 401) {
    onSessionLost();
  }
  throw new Refusal(problem);
}

export function get<T>(path: string): Promise<T> {
  return send<T>(path, {});
}

export function post<T = void>(path: string, body: object = {}): Promise<T> {
  return withFreshToken(() =>
    send<T>(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token },
      body: JSON.stringify(body),
    }),
  );
}

/** Envoie un fichier seul, avec son nom dans l'adresse. fetch ne dit pas où en est un envoi : XMLHttpRequest le dit. */
export function upload<T>(path: string, file: File, onProgress: (share: number) => void, signal?: AbortSignal): Promise<T> {
  const attempt = () =>
    new Promise<T>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("POST", `${path}?name=${encodeURIComponent(file.name)}`);
      request.setRequestHeader("Content-Type", "application/octet-stream");
      request.setRequestHeader("X-CSRF-TOKEN", token);
      request.responseType = "json";
      request.upload.onprogress = ({ loaded, total }) => onProgress(loaded / total);
      request.upload.onload = () => onProgress(1);
      request.onerror = request.onabort = () => reject(new Refusal({ problem: "NETWORK" }));
      request.onload = () => {
        if (request.status === 200) {
          resolve(request.response as T);
          return;
        }
        if (request.status === 401) {
          onSessionLost();
        }
        reject(new Refusal((request.response as Problem | null) ?? { problem: "SERVER" }));
      };
      signal?.addEventListener("abort", () => request.abort());
      request.send(file);
    });
  return withFreshToken(attempt);
}

async function withFreshToken<T>(attempt: () => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    // La page de connexion est restée ouverte longtemps : son jeton a expiré, le serveur en donne un autre.
    if (error instanceof Refusal && error.details.problem === "TOKEN") {
      await loadSession();
      return attempt();
    }
    throw error;
  }
}

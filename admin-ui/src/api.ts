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

export interface Problem {
  problem: string;
  remaining?: number;
  missing?: number;
  until?: string;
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

export async function post<T = void>(path: string, body: object = {}): Promise<T> {
  const attempt = () =>
    send<T>(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token },
      body: JSON.stringify(body),
    });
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

import { expect } from "@playwright/test";
import { explained } from "./explained.ts";

// ZAP, un pirate automatique, piloté par ses commandes. Il ne répond qu'à l'intérieur du site jetable.

export const ZAP = "http://127.0.0.1:8095";

export interface Alert {
  id: string;
  alert: string;
  risk: "High" | "Medium" | "Low" | "Informational";
  confidence: string;
  method: string;
  url: string;
  param: string;
  attack: string;
  evidence: string;
  pluginId: string;
  other: string;
  messageId: string;
  /** Les en-têtes de la réponse qui a donné cette alerte. */
  answer: string;
}

interface Seen {
  id: string;
  requestHeader: string;
  requestBody: string;
  responseHeader: string;
  responseBody: string;
}

export async function zap<T = Record<string, string>>(command: string, values: Record<string, string | number> = {}): Promise<T> {
  const query = new URLSearchParams(Object.entries(values).map(([name, value]) => [name, String(value)]));
  // ZAP refuse un type suivi de « ;charset=UTF-8 », que le navigateur ajoute de lui-même.
  const answer = await fetch(`${ZAP}/JSON/${command}/`, { method: "POST", body: String(query), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  const body = await answer.json();
  expect(answer.status, `${command} : ${JSON.stringify(body)}`).toBe(200);
  return body as T;
}

/** Une adresse sans ses identifiants : « /api/articles/{id}/publish ». */
export const shape = (path: string) =>
  path
    .replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "{id}")
    .replace(/[0-9a-f]{32}(-\d+)?\.(webp|pdf|jpg|png)$/, "{file}");

export interface Target {
  /** « POST /api/articles/{id} » */
  name: string;
  method: string;
  url: string;
  body: string;
}

/** ZAP garde la première demande acceptée à chaque adresse. Il l'oublie, pour retenir la prochaine. */
export async function forget(url: string, body: object): Promise<void> {
  await zap("core/action/deleteSiteNode", { url, method: "POST", postData: JSON.stringify(body) });
}

/** La demande qui a donné cette alerte, envoyée encore une fois avec ces données. */
export async function resend({ messageId }: Alert, change: (body: string) => string): Promise<Seen> {
  const { message } = await zap<{ message: Seen }>("core/view/message", { id: messageId });
  const body = change(message.requestBody);
  const header = message.requestHeader.replace(/^content-length: \d+/im, `Content-Length: ${Buffer.byteLength(body)}`);
  return (await zap<{ sendRequest: Seen[] }>("core/action/sendRequest", { request: header + body })).sendRequest[0]!;
}

/** Une cible par sorte de demande : la dernière que le site a acceptée pendant la visite. */
export async function targets(base: string, kept: (name: string) => boolean): Promise<Target[]> {
  const found = new Map<string, Target>();
  const { messages } = await zap<{ messages: Seen[] }>("core/view/messages", { baseurl: base });
  for (const { requestHeader, requestBody, responseHeader } of messages) {
    const [method, url] = requestHeader.split(" ") as [string, string];
    const status = Number(responseHeader.split(" ")[1]);
    const { pathname, searchParams } = new URL(url);
    const names = [...new Set(searchParams.keys())].sort().join("&");
    const name = `${method} ${shape(pathname)}${names && `?${names}`}`;
    if (status < 400 && !pathname.startsWith("/assets/") && kept(name)) {
      found.set(name, { name, method, url, body: requestBody });
    }
  }
  // ZAP cite les images parmi ses adresses, mais jamais parmi ses messages.
  const { urls } = await zap<{ urls: string[] }>("core/view/urls", { baseurl: base });
  for (const url of urls) {
    const name = `GET ${shape(new URL(url).pathname)}`;
    if (name.endsWith("/{file}") && kept(name)) {
      found.set(name, { name, method: "GET", url, body: "" });
    }
  }
  return [...found.values()];
}

/** Ce que le site n'utilise pas : ZAP ne perd pas de temps à y chercher des failles. */
const absent = /^(Db\.(?!PostgreSQL)|OS\.(Windows|MacOS)|WS\.IIS|Language\.(ASP|PHP|Python|Ruby|C$))/;

/** Dit à ZAP avec quoi le site est fait. Rend le numéro de ce réglage. */
export async function describeSite(addresses: string[]): Promise<string> {
  const contextName = "site";
  const { contextId } = await zap<{ contextId: string }>("context/action/newContext", { contextName });
  for (const address of addresses) {
    await zap("context/action/includeInContext", { contextName, regex: `${address.replaceAll(".", "\\.")}.*` });
  }
  const { technologyList } = await zap<{ technologyList: string[] }>("context/view/technologyList");
  await zap("context/action/excludeContextTechnologies", { contextName, technologyNames: technologyList.filter((name) => absent.test(name)).join(",") });
  return contextId;
}

/**
 * Deux façons d'attaquer. Une page reçoit toutes les règles, sauf celle qui change seulement le nom du navigateur.
 * Une réponse de l'administration est une donnée, jamais une page : ouvrir Firefox pour y chercher un script serait inutile, et très long.
 */
export async function choosePolicies(): Promise<void> {
  const userAgentFuzzer = "10104";
  const scriptInPage = "40026";
  for (const [scanPolicyName, ids] of [["pages", userAgentFuzzer], ["data", `${userAgentFuzzer},${scriptInPage}`]] as const) {
    await zap("ascan/action/addScanPolicy", { scanPolicyName });
    await zap("ascan/action/disableScanners", { ids, scanPolicyName });
  }
}

/** Attaque ces cibles, quatre à la fois. Dit combien de demandes chacune a reçues. */
export async function attack(aims: Target[], contextId: string, minutes: number): Promise<Map<string, number>> {
  const sent = new Map<string, number>();
  const waiting = [...aims];
  const end = Date.now() + minutes * 60_000;
  const worker = async () => {
    for (let aim = waiting.shift(); aim; aim = waiting.shift()) {
      const start = Date.now();
      const scanPolicyName = aim.name.includes(" /api/") ? "data" : "pages";
      const { scan } = await zap<{ scan: string }>("ascan/action/scan", { url: aim.url, recurse: "false", contextId, scanPolicyName, method: aim.method, postData: aim.body });
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const { status } = await zap<{ status: string }>("ascan/view/status", { scanId: scan! });
        if (status === "100") {
          break;
        }
        expect(Date.now(), `L'attaque dure trop longtemps, à « ${aim.name} » (${status} %)`).toBeLessThan(end);
      }
      const { scans } = await zap<{ scans: { id: string; reqCount: string }[] }>("ascan/view/scans");
      sent.set(aim.name, Number(scans.find(({ id }) => id === scan)!.reqCount));
      console.log(`${aim.name} : ${sent.get(aim.name)} demandes, ${Math.round((Date.now() - start) / 1000)} s`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return sent;
}

export interface Group extends Alert {
  places: string[];
  /** Pourquoi cette alerte n'est pas une faille, quand c'est établi. */
  why: string | undefined;
}

export const allAlerts = async (): Promise<Alert[]> => (await zap<{ alerts: Alert[] }>("alert/view/alerts")).alerts;

/**
 * Les alertes, regroupées par défaut et par sorte d'adresse. Celles qui ont une explication sont à part.
 *
 * @param harmless ce que l'examen a déjà vérifié lui-même : le numéro de l'alerte, et ce qu'il a constaté
 */
export async function alerts(harmless: Map<string, string>): Promise<Group[]> {
  const groups = new Map<string, Group>();
  for (const alert of await allAlerts()) {
    if (["High", "Medium"].includes(alert.risk)) {
      alert.answer = (await zap<{ message: Seen }>("core/view/message", { id: alert.messageId })).message.responseHeader;
    }
    const why = explained(alert) ?? harmless.get(alert.id);
    const key = `${alert.pluginId} ${alert.alert} ${alert.risk} ${why}`;
    const { host, pathname } = new URL(alert.url);
    const place = `${alert.method} ${host}${shape(pathname)}${alert.param && ` (${alert.param})`}`;
    const group = groups.get(key) ?? { ...alert, places: [], why };
    if (!group.places.includes(place)) {
      group.places.push(place);
    }
    groups.set(key, group);
  }
  const order = ["High", "Medium", "Low", "Informational"];
  return [...groups.values()].sort((a, b) => order.indexOf(a.risk) - order.indexOf(b.risk));
}

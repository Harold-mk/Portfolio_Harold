import { type Page, expect } from "@playwright/test";

// Le formulaire de contact, vu par un visiteur.

export const SENT = { sent: true, day: "25 déc", year: "2026" };

export const line = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const sendButton = (page: Page) => page.locator("[data-form] [type=submit]");

export async function fill(page: Page, changes: { name?: string; email?: string; message?: string } = {}): Promise<void> {
  await line(page, "Nom").fill(changes.name ?? "Camille Martin");
  await line(page, "E-mail").fill(changes.email ?? "camille.martin@example.com");
  await page.getByRole("radio", { name: "Un projet" }).check();
  await line(page, "Message").fill(changes.message ?? "Bonjour Harold,\n\nSeriez-vous disponible pour un échange ?");
}

/** Le serveur répond ce que le test décide, dans l'ordre. La dernière réponse se répète. Rend les formulaires reçus. */
export async function answerWith(page: Page, ...replies: (object | "LOST")[]): Promise<URLSearchParams[]> {
  const received: URLSearchParams[] = [];
  await page.route("**/contact", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    received.push(new URLSearchParams(route.request().postData()!));
    const reply = replies[Math.min(received.length, replies.length) - 1]!;
    await (reply === "LOST" ? route.abort() : route.fulfill({ json: reply }));
  });
  return received;
}

/**
 * Envoie pour de vrai. SEC-11 compte ces envois : cinq par heure pour une même connexion, et tous les tests partagent la même.
 * Les tests en font quatre. Un deuxième lancement dans l'heure demande donc une base neuve.
 */
export async function sendForReal(page: Page): Promise<void> {
  // Le site refuse un envoi en moins de trois secondes.
  await page.waitForTimeout(3_100);
  const answer = page.waitForResponse((response) => response.request().method() === "POST");
  await sendButton(page).click();
  const status = (await answer).status();
  expect(status, "Cinq envois depuis une heure ? docker compose --profile tests rm -sf database-tests site-tests access-links-tests umami-tests visits-database-tests").not.toBe(429);
}

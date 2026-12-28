import { defineConfig, devices } from "@playwright/test";
import { ZAP } from "./attack/zap.ts";

// L'examen de sécurité (SEC-33) : un navigateur visite tout le site à travers ZAP, puis ZAP attaque ce qu'il a vu.
// Il se lance à part, car il est long : voir tools/attack/compose.yaml.
export default defineConfig({
  testDir: "./attack",
  globalSetup: "./tests/admin.ts",
  workers: 1,
  retries: 0,
  timeout: 110 * 60_000,
  reporter: [["list"]],
  use: { ...devices["Desktop Chrome"], baseURL: process.env.SITE_URL!, locale: "fr-FR", proxy: { server: ZAP } },
});

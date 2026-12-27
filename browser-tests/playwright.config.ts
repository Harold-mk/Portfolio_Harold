import { defineConfig, devices } from "@playwright/test";

const speed = /speed\.spec\.ts/;
const chromeOnly = /(admin-keyboard|captures|files|reading|speed|zoom)\.spec\.ts/;

// Les moteurs de Chrome, de Firefox et de Safari. Le dernier n'est pas Safari lui-même :
// un essai sur un vrai iPhone reste à faire à l'étape 9.
export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/admin.ts",
  fullyParallel: true,
  // GitHub prête quatre processeurs. Un ordinateur en a souvent plus : la moitié suffit.
  workers: process.env.CI ? 4 : "50%",
  forbidOnly: !!process.env.CI,
  retries: 0,
  // Sur GitHub, le nom d'un essai en échec s'affiche aussi sur la page du contrôle.
  reporter: [["list"], ["html", { open: "never" }], ...(process.env.CI ? ([["github"]] as const) : [])],
  use: {
    baseURL: process.env.SITE_URL ?? "http://localhost:8080",
    locale: "fr-FR",
    trace: "retain-on-failure",
  },
  expect: {
    toHaveScreenshot: { animations: "disabled", maxDiffPixelRatio: 0.001 },
  },
  snapshotPathTemplate: "{testDir}/captures/{arg}{ext}",
  projects: [
    { name: "chrome", use: { ...devices["Desktop Chrome"] }, testIgnore: speed },
    // Les captures vérifient le dessin, les fichiers vérifient le serveur, la lecture compare des textes, et le zoom des tailles : un seul navigateur suffit.
    // Le clavier de l'administration se parcourt dans Chrome, le navigateur de Harold. Le reste du clavier se vérifie dans les trois.
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, testIgnore: chromeOnly },
    { name: "safari", use: { ...devices["Desktop Safari"] }, testIgnore: chromeOnly },
    // La vitesse se mesure seule, quand les autres tests sont finis.
    { name: "vitesse", use: { ...devices["Desktop Chrome"] }, testMatch: speed, dependencies: ["chrome", "firefox", "safari"] },
  ],
});

import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

// Muss zu BETTER_AUTH_URL passen, damit Links aus E-Mails auf den Testserver zeigen.
const PORT = Number(process.env.E2E_PORT ?? 3000);
// Eigener Mail-Ordner für die Tests: ./.dev-mail der lokalen Entwicklung bleibt unberührt.
const E2E_MAIL_DIR = process.env.E2E_MAIL_DIR ?? path.join(process.cwd(), ".e2e-mail");

/**
 * End-to-End-Tests gegen den Produktionsbuild.
 * Voraussetzungen: `pnpm build`, migrierte und geseedete Datenbank,
 * MAIL_TRANSPORT="file" (Mails landen in ./.e2e-mail und werden von dort gelesen).
 * Testkonten (@e2e.example.com) werden nach dem Lauf entfernt; der
 * Meldungs-Test legt einen Report in der Entwicklungsdatenbank an.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  // Ein lokaler Server bedient alle Worker; Passwort-Hashing (scrypt) ist absichtlich
  // rechenintensiv. Mehr Worker führen zu Wartezeiten statt zu schnelleren Läufen.
  workers: process.env.CI ? 2 : 4,
  // Ablauf-Tests mit mehreren Konten (Registrierung, Projekt, Freigabe, Moderation)
  // brauchen unter paralleler Last 15–25 s; direkt nach einem Build erneuert der
  // Server zusätzlich alle vorgerenderten Seiten im Hintergrund.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  outputDir: process.env.OMSI_ISOLATED_TEST === "1" ? ".test-env/playwright-results" : "test-results",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "de-DE",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.OMSI_MANAGED_TEST_SERVER === "1" ? undefined : {
    command: `node node_modules/next/dist/bin/next start -H localhost --port ${PORT}`,
    url: `http://localhost:${PORT}/de`,
    // Nie einen schon laufenden Server mitbenutzen (z. B. `pnpm dev` oder einen
    // hängengebliebenen Testserver): Ist der Port belegt, bricht der Lauf ab.
    reuseExistingServer: false,
    timeout: 60_000,
    env: { MAIL_TRANSPORT: "file", DEV_MAIL_DIR: E2E_MAIL_DIR, LINK_CHECK_ENABLED: "false", MEDIA_STORAGE: "local" },
  },
});

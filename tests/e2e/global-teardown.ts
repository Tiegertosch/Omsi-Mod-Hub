import { execFileSync } from "node:child_process";

/**
 * Entfernt die in E2E-Tests angelegten Konten. Läuft als eigenes tsx-Skript,
 * weil der generierte Prisma-Client ein ES-Modul ist.
 */
export default function globalTeardown() {
  if (process.env.OMSI_ISOLATED_TEST === "1") return;
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/cleanup-e2e.ts"], { stdio: "inherit" });
}

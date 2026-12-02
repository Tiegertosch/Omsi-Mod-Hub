import "server-only";

import { db } from "@/lib/db";
import { nextLinkCheck } from "@/lib/link-check";

import { probeDownloadLink } from "./link-probe";

const eligible = {
  status: { not: "BLOCKED" },
  version: { project: { status: "PUBLISHED", isSample: false } },
} as const;

const INTERVAL_MS = 60_000;
const LEASE_MS = 5 * INTERVAL_MS;
const BATCH_SIZE = 5;

type WorkerState = { timer?: ReturnType<typeof setInterval>; running?: boolean };
const globalState = globalThis as typeof globalThis & { omsiDownloadLinkCheck?: WorkerState };

async function checkDueLinks() {
  const links = await db.externalLink.findMany({
    where: { ...eligible, automaticCheckDueAt: { lte: new Date() } },
    orderBy: [{ automaticCheckDueAt: "asc" }, { id: "asc" }],
    take: BATCH_SIZE,
    select: { id: true, url: true, automaticCheckDueAt: true, automaticMissingCount: true },
  });

  for (const link of links) {
    const target = { ...eligible, id: link.id, url: link.url };
    const reservedUntil = new Date(Date.now() + LEASE_MS);
    // Eine Instanz reserviert je Link. Nach einem Prozessabbruch läuft die Reservierung ab.
    const claimed = await db.externalLink.updateMany({
      where: { ...target, automaticCheckDueAt: link.automaticCheckDueAt },
      data: { automaticCheckDueAt: reservedUntil },
    });
    if (claimed.count !== 1) continue;

    const result = await probeDownloadLink(link.url);
    await db.externalLink.updateMany({
      // Bearbeitete, gesperrte oder inzwischen unveröffentlichte Ziele ignorieren.
      where: { ...target, automaticCheckDueAt: reservedUntil },
      data: nextLinkCheck(result, link.automaticMissingCount, new Date()),
    });
  }
}

export function startDownloadLinkChecks(): void {
  const state = (globalState.omsiDownloadLinkCheck ??= {});
  if (state.timer) return;

  const run = () => {
    if (state.running) return;
    state.running = true;
    void checkDueLinks()
      .catch(() => console.error("[link-check] Hintergrundprüfung konnte nicht abgeschlossen werden."))
      .finally(() => { state.running = false; });
  };
  state.timer = setInterval(run, INTERVAL_MS);
  state.timer.unref();
  run();
}

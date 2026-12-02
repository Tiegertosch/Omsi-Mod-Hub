import type { Instrumentation } from "next";

/**
 * Startet die Mail-Warteschlange und die aktivierte Downloadlink-Prüfung.
 *
 * Nicht beim Build: Dort starten ebenfalls Server-Instanzen zum Vorrendern.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { startMailOutbox } = await import("./server/mail-outbox");
  startMailOutbox();
  const linkCheckEnabled = process.env.LINK_CHECK_ENABLED;
  if (linkCheckEnabled === "true" || (linkCheckEnabled === undefined && process.env.NODE_ENV === "production")) {
    const { startDownloadLinkChecks } = await import("./server/link-check-worker");
    startDownloadLinkChecks();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (_error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { recordApplicationError } = await import("./server/application-health");
  recordApplicationError(context.routeType, "unhandled");
};

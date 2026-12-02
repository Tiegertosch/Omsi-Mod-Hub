import "server-only";

const ERROR_LIMIT = 5;
const ERROR_WINDOW_MS = 10 * 60 * 1000;

type ErrorArea = "action" | "render" | "route" | "proxy" | "auth" | "projects" | "reports";
type ErrorCategory = "unhandled" | "handled";

const healthState = globalThis as typeof globalThis & { omsiApplicationErrorTimes?: number[] };

export function recordApplicationError(area: ErrorArea, category: ErrorCategory): void {
  const times = (healthState.omsiApplicationErrorTimes ??= []);
  // Next kann Instrumentation und Routen getrennt bündeln. Beide lesen denselben
  // Zustand. Für die Alarmschwelle reichen die fünf jüngsten Zeitpunkte.
  if (times.length === ERROR_LIMIT) times.shift();
  times.push(performance.now());
  console.error(`[application-health] ${area} ${category}`);
}

export function hasApplicationErrorSpike(): boolean {
  const times = healthState.omsiApplicationErrorTimes;
  return times?.length === ERROR_LIMIT && performance.now() - times[0] < ERROR_WINDOW_MS;
}

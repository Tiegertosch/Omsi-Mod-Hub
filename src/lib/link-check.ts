export const CONFIRMED_MISSING_COUNT = 2;

export type LinkProbeResult = "reachable" | "missing" | "inconclusive";

export function nextLinkCheck(result: LinkProbeResult, previousCount: number, now: Date) {
  let missingCount = 0;
  let delayMinutes = 1440;
  if (result === "missing") {
    missingCount = Math.min(previousCount + 1, CONFIRMED_MISSING_COUNT);
    if (missingCount < CONFIRMED_MISSING_COUNT) delayMinutes = 30;
  }
  if (result === "inconclusive") {
    // Eine bestehende Warnung bleibt bis zu einer erfolgreichen Prüfung bestehen.
    if (previousCount >= CONFIRMED_MISSING_COUNT) missingCount = CONFIRMED_MISSING_COUNT;
    delayMinutes = 360;
  }

  return {
    automaticMissingCount: missingCount,
    automaticCheckDueAt: new Date(now.getTime() + delayMinutes * 60_000),
  };
}

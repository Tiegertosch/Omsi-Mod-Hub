import { afterEach, expect, it, vi } from "vitest";

import { startDownloadLinkChecks } from "@/server/link-check-worker";

const { findMany, updateMany, probeDownloadLink } = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  probeDownloadLink: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: { externalLink: { findMany, updateMany } } }));
vi.mock("@/server/link-probe", () => ({ probeDownloadLink }));

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("prüft nur reservierte Links und schreibt nur das automatische Ergebnis zurück", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("omsiDownloadLinkCheck", undefined);
  const due = new Date("2026-12-02T18:00:00Z");
  vi.setSystemTime(due);
  const url = "https://downloads.example.com/pack";
  const candidate = { url, automaticCheckDueAt: due, automaticMissingCount: 1 };
  findMany.mockResolvedValue([{ ...candidate, id: "claimed-by-other-worker" }, { ...candidate, id: "checked-link" }]);
  updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValue({ count: 1 });
  probeDownloadLink.mockResolvedValue("missing");

  startDownloadLinkChecks();
  await vi.advanceTimersByTimeAsync(0);

  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
    status: { not: "BLOCKED" },
    version: { project: { status: "PUBLISHED", isSample: false } },
    automaticCheckDueAt: { lte: due },
  } }));
  expect(probeDownloadLink).toHaveBeenCalledExactlyOnceWith(url);
  expect(updateMany).toHaveBeenLastCalledWith({
    where: {
      id: "checked-link",
      url,
      status: { not: "BLOCKED" },
      version: { project: { status: "PUBLISHED", isSample: false } },
      automaticCheckDueAt: new Date("2026-12-02T18:05:00Z"),
    },
    data: { automaticMissingCount: 2, automaticCheckDueAt: new Date("2026-12-03T18:00:00Z") },
  });
});

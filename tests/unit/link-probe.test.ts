import { EventEmitter } from "node:events";
import type { IncomingMessage, RequestOptions } from "node:http";

import { beforeEach, expect, it, vi } from "vitest";

import { CONFIRMED_MISSING_COUNT, nextLinkCheck } from "@/lib/link-check";
import { probeDownloadLink } from "@/server/link-probe";

const { resolve4, resolve6, request } = vi.hoisted(() => ({
  resolve4: vi.fn<(hostname: string) => Promise<string[]>>(),
  resolve6: vi.fn<(hostname: string) => Promise<string[]>>(),
  request: vi.fn<(options: RequestOptions, callback: (response: IncomingMessage) => void) => EventEmitter>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolve4 = resolve4;
    resolve6 = resolve6;
    cancel() {}
  },
}));
vi.mock("node:http", () => ({ request }));
vi.mock("node:https", () => ({ request }));

function reply(statusCode: number, location?: string) {
  request.mockImplementationOnce((_options, callback) => Object.assign(new EventEmitter(), {
    end: () => callback({ statusCode, headers: { location }, destroy: vi.fn() } as unknown as IncomingMessage),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  resolve4.mockResolvedValue(["93.184.215.14"]);
  resolve6.mockResolvedValue([]);
});

it("prüft HTTPS an einer validierten IP und behält Host sowie TLS-Namen bei", async () => {
  reply(200);
  await expect(probeDownloadLink("https://downloads.example.com/mod.zip?v=1")).resolves.toBe("reachable");
  expect(request).toHaveBeenCalledWith(expect.objectContaining({
    hostname: "93.184.215.14",
    servername: "downloads.example.com",
    rejectUnauthorized: true,
    path: "/mod.zip?v=1",
    method: "HEAD",
    agent: false,
    headers: expect.objectContaining({ Host: "downloads.example.com" }),
  }), expect.any(Function));
});

it("verwirft ein gemischtes DNS-Ergebnis vor dem Verbindungsaufbau", async () => {
  resolve6.mockResolvedValue(["fd00::1"]);
  await expect(probeDownloadLink("https://downloads.example.com/pack")).resolves.toBe("inconclusive");
  expect(request).not.toHaveBeenCalled();
});

it("löst Weiterleitungen separat auf und verbindet sich nicht mit einem internen Ziel", async () => {
  resolve4.mockResolvedValueOnce(["93.184.215.14"]).mockResolvedValueOnce(["10.0.0.8"]);
  reply(302, "https://redirect.example.com/pack");
  await expect(probeDownloadLink("https://downloads.example.com/pack")).resolves.toBe("inconclusive");
  expect(resolve4).toHaveBeenLastCalledWith("redirect.example.com");
  expect(request).toHaveBeenCalledTimes(1);
});

it.each(["http://192.0.2.15/pack", "http://[2002:a00:8::1]/pack", "https://downloads.example.com:8443/pack"])(
  "überspringt reservierte Adressen und nicht standardmäßige Ports: %s",
  async (url) => {
    await expect(probeDownloadLink(url)).resolves.toBe("inconclusive");
    expect(request).not.toHaveBeenCalled();
  },
);

it("wertet HEAD-404 mit einem erfolgreichen GET als erreichbar", async () => {
  reply(404);
  reply(206);
  await expect(probeDownloadLink("https://downloads.example.com/pack")).resolves.toBe("reachable");
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({
    method: "GET",
    headers: expect.objectContaining({ Range: "bytes=0-0" }),
  }), expect.any(Function));
});

it("erkennt 410 aus einem begrenzten GET, behandelt Zugriffssperren aber als unklar", async () => {
  reply(405);
  reply(410);
  await expect(probeDownloadLink("https://downloads.example.com/pack")).resolves.toBe("missing");
  reply(403);
  await expect(probeDownloadLink("https://downloads.example.com/pack")).resolves.toBe("inconclusive");
});

it("benötigt zwei eindeutige Fehlschläge und entfernt den Hinweis erst bei Erfolg", () => {
  const now = new Date("2026-12-02T18:00:00Z");
  const first = nextLinkCheck("missing", 0, now);
  expect(first).toEqual({ automaticMissingCount: 1, automaticCheckDueAt: new Date("2026-12-02T18:30:00Z") });
  expect(nextLinkCheck("inconclusive", first.automaticMissingCount, now).automaticMissingCount).toBe(0);
  const confirmed = nextLinkCheck("missing", first.automaticMissingCount, first.automaticCheckDueAt);
  expect(confirmed.automaticMissingCount).toBe(CONFIRMED_MISSING_COUNT);
  expect(confirmed.automaticCheckDueAt).toEqual(new Date("2026-12-03T18:30:00Z"));
  expect(nextLinkCheck("inconclusive", confirmed.automaticMissingCount, now).automaticMissingCount).toBe(CONFIRMED_MISSING_COUNT);
  expect(nextLinkCheck("reachable", confirmed.automaticMissingCount, now).automaticMissingCount).toBe(0);
});

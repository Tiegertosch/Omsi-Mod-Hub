import { APIError } from "better-auth/api";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/application/route";
import { onRequestError } from "@/instrumentation";
import { mapAuthError } from "@/server/auth-errors";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] });
  vi.stubGlobal("omsiApplicationErrorTimes", undefined);
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function reportActionError() {
  return onRequestError(
    new Error("interne Datenbankdetails"),
    { path: "/de/dashboard?name=privat", method: "POST", headers: { cookie: "privat" } },
    { routerKind: "App Router", routePath: "/[locale]/dashboard", routeType: "action", revalidateReason: undefined },
  );
}

it("meldet den fünften Fehler und gibt nach Ablauf des gleitenden Fensters Entwarnung", async () => {
  expect((await GET()).status).toBe(200);
  for (let count = 0; count < 4; count++) await reportActionError();
  expect((await GET()).status).toBe(200);

  vi.advanceTimersByTime(60_000);
  await reportActionError();
  const alert = await GET();
  expect(alert.status).toBe(503);
  expect(alert.headers.get("Cache-Control")).toBe("no-store");
  expect(await alert.json()).toEqual({ status: "error" });
  expect(vi.mocked(console.error).mock.calls).toEqual(
    Array.from({ length: 5 }, () => ["[application-health] action unhandled"]),
  );

  vi.advanceTimersByTime(9 * 60_000);
  const recovered = await GET();
  expect(recovered.status).toBe(200);
  expect(await recovered.json()).toEqual({ status: "ok" });

  for (let count = 0; count < 4; count++) await reportActionError();
  expect((await GET()).status).toBe(503);
});

it("zählt interne Auth-Fehler, aber keine erwarteten Anmeldefehler oder Build-Fehler", async () => {
  for (let count = 0; count < 4; count++) await reportActionError();
  vi.stubEnv("NEXT_PHASE", "phase-production-build");
  await reportActionError();
  vi.stubEnv("NEXT_PHASE", "");

  expect(mapAuthError(new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD" }))).toBe("invalid_credentials");
  expect((await GET()).status).toBe(200);

  expect(mapAuthError(new APIError("INTERNAL_SERVER_ERROR"))).toBe("generic");
  expect((await GET()).status).toBe(503);
  expect(console.error).toHaveBeenLastCalledWith("[application-health] auth handled");
});

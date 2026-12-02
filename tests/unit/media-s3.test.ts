import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, expect, it, vi } from "vitest";

import { createS3MediaStore } from "@/server/media-s3";
import { signS3Request } from "@/server/media-s3-signature";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllEnvs());

it("berechnet die dokumentierte AWS-SigV4-Signatur für GET", () => {
  const headers = signS3Request({
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    region: "us-east-1",
  }, {
    url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
    method: "GET",
    headers: { range: "bytes=0-9" },
  }, new Date("2013-05-24T00:00:00Z"));
  expect(headers.authorization).toContain("Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
});

it("lädt Bilder hoch, schützt bestehende Schlüssel und liefert oder löscht sie über S3", async () => {
  const objects = new Map<string, Buffer>();
  const server = createServer(async (req, res) => {
    const key = req.url ?? "";
    if (!key.match(/^\/omsi-testbilder\/[a-f0-9]{32}\.webp$/) ||
      !req.headers.authorization?.startsWith("AWS4-HMAC-SHA256 Credential=test-key/")) {
      res.writeHead(400).end();
      return;
    }
    if (req.method === "PUT") {
      if (req.headers["if-none-match"] !== "*" || req.headers["content-type"] !== "image/webp") {
        res.writeHead(400).end();
        return;
      }
      if (objects.has(key)) {
        res.writeHead(412).end();
        return;
      }
      const body: Buffer[] = [];
      for await (const chunk of req) body.push(chunk);
      const bytes = Buffer.concat(body);
      if (req.headers["x-amz-content-sha256"] !== createHash("sha256").update(bytes).digest("hex")) {
        res.writeHead(400).end();
        return;
      }
      objects.set(key, bytes);
      res.writeHead(200).end();
    } else if (req.method === "DELETE") {
      objects.delete(key);
      res.writeHead(204).end();
    } else {
      const bytes = objects.get(key);
      res.writeHead(bytes ? 200 : 404).end(bytes);
    }
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Testserver ist nicht erreichbar.");
    vi.stubEnv("MEDIA_STORAGE", "s3");
    vi.stubEnv("MEDIA_S3_ENDPOINT", `http://127.0.0.1:${address.port}`);
    vi.stubEnv("MEDIA_S3_REGION", "us-east-1");
    vi.stubEnv("MEDIA_S3_BUCKET", "omsi-testbilder");
    vi.stubEnv("MEDIA_S3_ACCESS_KEY_ID", "test-key");
    vi.stubEnv("MEDIA_S3_SECRET_ACCESS_KEY", "test-secret");

    const { storeMedia, readMedia, deleteMedia } = await import("@/server/storage");
    const data = Buffer.from("WebP-Testobjekt");
    const key = await storeMedia(data);
    expect(await readMedia(key)).toEqual(data);

    const remote = createS3MediaStore();
    expect(await remote.create(key, Buffer.from("anderer Inhalt"))).toBe(false);
    expect(await readMedia(key)).toEqual(data);
    await expect(remote.read("../invalid.webp")).rejects.toThrow("Medien-Schlüssel");
    await deleteMedia(key);
    expect(await readMedia(key)).toBeNull();
    await deleteMedia(key);
    expect(objects.size).toBe(0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

it("speichert Bilder ohne S3-Konfiguration weiterhin im lokalen Verzeichnis", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "omsi-media-test-"));
  vi.resetModules();
  vi.stubEnv("MEDIA_STORAGE", undefined);
  vi.stubEnv("UPLOAD_DIR", directory);
  try {
    const { storeMedia, readMedia, deleteMedia } = await import("@/server/storage");
    const data = Buffer.from("Lokales Bild");
    const key = await storeMedia(data);
    expect(await readMedia(key)).toEqual(data);
    await deleteMedia(key);
    expect(await readMedia(key)).toBeNull();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

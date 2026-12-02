import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { promisify } from "node:util";

import { expect, it } from "vitest";

import { createPrismaClient } from "@/lib/prisma-factory";

const exec = promisify(execFile);

it.skipIf(process.env.OMSI_ISOLATED_TEST !== "1")("kopiert nur referenzierte Bilder und schützt vorhandene Zielobjekte", async () => {
  const database = new URL(process.env.DATABASE_URL ?? "");
  if (database.hostname !== "127.0.0.1" || database.username !== "omsi_test") {
    throw new Error("Der Test braucht das temporäre PostgreSQL aus scripts/test-local.mjs.");
  }
  const uploads = process.env.UPLOAD_DIR!;
  const db = createPrismaClient();
  const keys = ["a", "b", "c"].map((letter) => `${letter.repeat(32)}.webp`);
  const contents = [Buffer.from("Titelbild"), Buffer.from("Screenshot"), Buffer.from("Ohne Referenz")];
  try {
    const category = await db.category.findFirstOrThrow({ select: { id: true } });
    const creator = await db.user.create({ data: { name: "Media Test", username: "media-test", email: "media-test@example.com" } });
    await db.project.create({ data: {
      slug: "media-test", license: "Test", categoryId: category.id, creatorId: creator.id,
      coverImageUrl: `/media/${keys[0]}`,
      screenshots: { create: { imageUrl: `/media/${keys[1]}`, altText: "Test" } },
    } });
  } finally {
    await db.$disconnect();
  }
  await mkdir(uploads, { recursive: true });
  await Promise.all(keys.map((key, index) => writeFile(path.join(uploads, key), contents[index])));

  const objects = new Map<string, Buffer>();
  const server = createServer(async (req, res) => {
    const key = req.url?.split("/").at(-1) ?? "";
    if (req.method === "PUT") {
      if (req.headers["if-none-match"] !== "*") return res.writeHead(400).end();
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      if (objects.has(key)) return res.writeHead(412).end();
      objects.set(key, Buffer.concat(chunks));
      return res.writeHead(200).end();
    }
    const bytes = objects.get(key);
    res.writeHead(bytes ? 200 : 404).end(bytes);
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("S3-Testserver ist nicht erreichbar.");
    const copy = () => exec(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/copy-media-to-s3.ts"], {
      env: {
        ...process.env,
        MEDIA_S3_ENDPOINT: `http://127.0.0.1:${address.port}`,
        MEDIA_S3_REGION: "us-east-1",
        MEDIA_S3_BUCKET: "omsi-testbilder",
        MEDIA_S3_ACCESS_KEY_ID: "test-key",
        MEDIA_S3_SECRET_ACCESS_KEY: "test-secret",
      },
      timeout: 15_000,
    });

    await expect(copy()).resolves.toMatchObject({ stdout: expect.stringContaining("2 kopiert") });
    expect([...objects.keys()].sort()).toEqual(keys.slice(0, 2));
    expect(objects.get(keys[0])).toEqual(contents[0]);
    expect(objects.get(keys[1])).toEqual(contents[1]);
    await expect(copy()).resolves.toMatchObject({ stdout: expect.stringContaining("2 bereits vorhanden") });

    const conflict = Buffer.from("Anderer Inhalt im Bucket");
    objects.set(keys[0], conflict);
    await expect(copy()).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("unterscheiden sich") });
    expect(objects.get(keys[0])).toEqual(conflict);
    expect(await readFile(path.join(uploads, keys[0]))).toEqual(contents[0]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}, 60_000);

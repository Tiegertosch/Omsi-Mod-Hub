import "dotenv/config";

import { readFile } from "node:fs/promises";

import { mediaKeyFromUrl } from "../src/lib/image-signature";
import { createPrismaClient } from "../src/lib/prisma-factory";
import { mediaFilePath } from "../src/server/media-files";
import { createS3MediaStore } from "../src/server/media-s3";

async function main() {
  const remote = createS3MediaStore();
  const db = createPrismaClient();
  try {
    const [projects, screenshots] = await Promise.all([
      db.project.findMany({ where: { coverImageUrl: { startsWith: "/media/" } }, select: { coverImageUrl: true } }),
      db.screenshot.findMany({ where: { imageUrl: { startsWith: "/media/" } }, select: { imageUrl: true } }),
    ]);
    const urls = [...projects.map((project) => project.coverImageUrl), ...screenshots.map((screenshot) => screenshot.imageUrl)];
    const keys = new Set(urls.map((url) => {
      const key = mediaKeyFromUrl(url);
      if (!key) throw new Error("Ungültiger Medien-Schlüssel in der Datenbank.");
      return key;
    }));

    let copied = 0;
    let failed = 0;
    for (const key of keys) {
      try {
        const source = await readFile(mediaFilePath(key));
        const created = await remote.create(key, source);
        const target = await remote.read(key);
        if (!target?.equals(source)) throw new Error("Kopie und Quelldatei unterscheiden sich.");
        if (created) copied += 1;
      } catch (error) {
        failed += 1;
        console.error(`${key}: ${error instanceof Error ? error.message : "Unbekannter Fehler."}`);
      }
    }
    console.log(`${keys.size} referenzierte Bilder, ${copied} kopiert, ${keys.size - copied - failed} bereits vorhanden, ${failed} fehlgeschlagen.`);
    if (failed) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Medienkopie konnte nicht ausgeführt werden.");
  process.exitCode = 1;
});

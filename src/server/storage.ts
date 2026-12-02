import "server-only";

import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";

import { MEDIA_KEY_PATTERN } from "@/lib/image-signature";

import { MEDIA_UPLOAD_DIR, mediaFilePath } from "./media-files";
import { createS3MediaStore } from "./media-s3";

let s3: ReturnType<typeof createS3MediaStore> | undefined;

function remoteStorage() {
  const storage = process.env.MEDIA_STORAGE ?? "local";
  if (storage === "local") return null;
  if (storage === "s3") return (s3 ??= createS3MediaStore());
  throw new Error("MEDIA_STORAGE muss local oder s3 sein.");
}

function isMissing(error: unknown) {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

export async function storeMedia(data: Buffer): Promise<string> {
  const key = `${randomBytes(16).toString("hex")}.webp`;
  const remote = remoteStorage();
  if (remote) {
    if (!(await remote.create(key, data))) throw new Error("Medien-Schlüssel existiert bereits.");
  } else {
    await mkdir(MEDIA_UPLOAD_DIR, { recursive: true });
    await writeFile(mediaFilePath(key), data, { flag: "wx" });
  }
  return key;
}

export async function readMedia(key: string): Promise<Buffer | null> {
  if (!MEDIA_KEY_PATTERN.test(key)) return null;
  const remote = remoteStorage();
  if (remote) return remote.read(key);
  try {
    return await readFile(mediaFilePath(key));
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function deleteMedia(key: string | null): Promise<void> {
  if (!key || !MEDIA_KEY_PATTERN.test(key)) return;
  try {
    const remote = remoteStorage();
    if (remote) await remote.delete(key);
    else await unlink(mediaFilePath(key));
  } catch (error) {
    // Aufrufer haben die Referenz häufig bereits aus der Datenbank entfernt.
    if (!isMissing(error)) console.error(`[media] Löschen fehlgeschlagen: ${key}`);
  }
}

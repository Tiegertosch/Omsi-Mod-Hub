import path from "node:path";

import { MEDIA_KEY_PATTERN } from "../lib/image-signature";

// Laufzeit-Verzeichnis: vom Build-Tracing ausnehmen.
export const MEDIA_UPLOAD_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "storage", "uploads"),
);

export function assertMediaKey(key: string) {
  if (!MEDIA_KEY_PATTERN.test(key)) throw new Error("Ungültiger Medien-Schlüssel.");
}

export function mediaFilePath(key: string) {
  assertMediaKey(key);
  return path.join(/*turbopackIgnore: true*/ MEDIA_UPLOAD_DIR, key);
}

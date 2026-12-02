import { assertMediaKey } from "./media-files";
import { signS3Request } from "./media-s3-signature";

export function createS3MediaStore(env: NodeJS.ProcessEnv = process.env) {
  const { MEDIA_S3_ENDPOINT, MEDIA_S3_REGION, MEDIA_S3_BUCKET, MEDIA_S3_ACCESS_KEY_ID, MEDIA_S3_SECRET_ACCESS_KEY } = env;
  if (!MEDIA_S3_ENDPOINT || !MEDIA_S3_REGION || !MEDIA_S3_BUCKET || !MEDIA_S3_ACCESS_KEY_ID || !MEDIA_S3_SECRET_ACCESS_KEY) {
    throw new Error("S3-Speicherkonfiguration für Bilder ist unvollständig.");
  }
  const endpoint = URL.canParse(MEDIA_S3_ENDPOINT) ? new URL(MEDIA_S3_ENDPOINT) : null;
  const loopback = endpoint && ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (!endpoint || (endpoint.protocol !== "https:" && !(loopback && endpoint.protocol === "http:")) ||
    endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash) {
    throw new Error("S3-Endpunkt muss eine Basis-URL mit HTTPS oder eine lokale Loopback-URL sein.");
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(MEDIA_S3_BUCKET) || !/^[a-z0-9-]+$/.test(MEDIA_S3_REGION)) {
    throw new Error("Ungültiger S3-Bucket oder ungültige S3-Region.");
  }
  const origin = endpoint.origin;

  const signing = {
    region: MEDIA_S3_REGION,
    accessKeyId: MEDIA_S3_ACCESS_KEY_ID,
    secretAccessKey: MEDIA_S3_SECRET_ACCESS_KEY,
    sessionToken: env.MEDIA_S3_SESSION_TOKEN,
  };

  async function send(method: "PUT" | "GET" | "DELETE", key: string, data?: Buffer) {
    assertMediaKey(key);
    const url = new URL(`/${MEDIA_S3_BUCKET}/${key}`, origin);
    const headers = signS3Request(signing, {
      url, method, body: data,
      headers: method === "PUT" ? { "content-type": "image/webp", "if-none-match": "*" } : undefined,
    }, new Date());

    return fetch(url, {
      method, headers,
      body: data && new Uint8Array(data),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  }

  return {
    async create(key: string, data: Buffer): Promise<boolean> {
      const response = await send("PUT", key, data);
      await response.body?.cancel();
      if (response.status === 412) return false;
      if (!response.ok) throw new Error(`S3-Upload fehlgeschlagen (HTTP ${response.status}).`);
      return true;
    },
    async read(key: string): Promise<Buffer | null> {
      const response = await send("GET", key);
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      await response.body?.cancel();
      if (response.status === 404) return null;
      throw new Error(`S3-Abruf fehlgeschlagen (HTTP ${response.status}).`);
    },
    async delete(key: string): Promise<void> {
      const response = await send("DELETE", key);
      await response.body?.cancel();
      if (!response.ok && response.status !== 404) throw new Error(`S3-Löschen fehlgeschlagen (HTTP ${response.status}).`);
    },
  };
}

import { createHash, createHmac } from "node:crypto";

type SigningOptions = { accessKeyId: string; secretAccessKey: string; sessionToken?: string; region: string };

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, value: string) => createHmac("sha256", key).update(value).digest();

/** SigV4 für einzelne S3-Objekte ohne Query-Parameter oder Streaming-Uploads. */
export function signS3Request(
  options: SigningOptions,
  request: { url: URL; method: string; headers?: Record<string, string>; body?: Buffer },
  now: Date,
) {
  const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const date = timestamp.slice(0, 8);
  const scope = `${date}/${options.region}/s3/aws4_request`;
  const payloadHash = sha256(request.body ?? "");
  const headers: Record<string, string> = {
    ...request.headers,
    host: request.url.host,
    "x-amz-date": timestamp,
    "x-amz-content-sha256": payloadHash,
    ...(options.sessionToken ? { "x-amz-security-token": options.sessionToken } : {}),
  };
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((name) => `${name}:${headers[name].trim().replace(/\s+/g, " ")}\n`).join("");
  const signedHeaders = names.join(";");
  // Bucket und Schlüssel bestehen ausschließlich aus ASCII-Zeichen, die keiner URL-Kodierung bedürfen.
  const canonicalRequest = [request.method, request.url.pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", timestamp, scope, sha256(canonicalRequest)].join("\n");
  const regionKey = hmac(hmac(`AWS4${options.secretAccessKey}`, date), options.region);
  const signature = hmac(hmac(hmac(regionKey, "s3"), "aws4_request"), stringToSign).toString("hex");
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${options.accessKeyId}/${scope},SignedHeaders=${signedHeaders},Signature=${signature}`;
  return headers;
}

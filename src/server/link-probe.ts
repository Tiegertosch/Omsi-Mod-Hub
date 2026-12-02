import "server-only";

import { Resolver } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

import { parseExternalUrl } from "@/lib/external-url";
import type { LinkProbeResult } from "@/lib/link-check";

const special = new BlockList();
const ipv4Subnets = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const;
for (const [address, bits] of ipv4Subnets) special.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) {
  special.addSubnet(address, bits, "ipv6");
}
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !special.check(address, "ipv4");
  if (family === 6) return globalIPv6.check(address, "ipv6") && !special.check(address, "ipv6");
  return false;
}

function emptyOnNoRecords(error: unknown): string[] {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ENODATA" || code === "ENOTFOUND") return [];
  throw error;
}

async function publicAddress(hostname: string, signal: AbortSignal): Promise<string | undefined> {
  if (isIP(hostname)) return isPublicAddress(hostname) ? hostname : undefined;
  const resolver = new Resolver({ timeout: 2000, tries: 1 });
  const cancel = () => resolver.cancel();
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const [ipv4, ipv6] = await Promise.all([
      resolver.resolve4(hostname).catch(emptyOnNoRecords),
      resolver.resolve6(hostname).catch(emptyOnNoRecords),
    ]);
    const addresses = [...ipv4, ...ipv6];
    // Ein gemischtes Ergebnis ausschließen. Der Request nutzt danach die geprüfte IP direkt.
    return addresses.every(isPublicAddress) ? addresses[0] : undefined;
  } finally {
    signal.removeEventListener("abort", cancel);
    resolver.cancel();
  }
}

type ProbeResponse = { status: number; location?: string };

function requestHeaders(url: URL, address: string, method: "HEAD" | "GET", signal: AbortSignal): Promise<ProbeResponse> {
  const tls = url.protocol === "https:";
  const name = url.hostname.replace(/^\[|\]$/g, "");
  return new Promise((resolve, reject) => {
    const req = (tls ? httpsRequest : httpRequest)({
      hostname: address,
      // Für TLS-Zertifikatsprüfung und SNI den ursprünglichen DNS-Namen verwenden.
      ...(tls ? { servername: isIP(name) ? "" : name, rejectUnauthorized: true } : {}),
      port: tls ? 443 : 80,
      path: url.pathname + url.search,
      method,
      agent: false,
      signal,
      maxHeaderSize: 16_384,
      headers: {
        Host: url.host,
        "User-Agent": "OMSI Mod Hub Link Checker",
        ...(method === "GET" ? { Range: "bytes=0-0" } : {}),
      },
    }, (response) => {
      resolve({ status: response.statusCode ?? 0, location: response.headers.location });
      response.destroy();
    });
    req.once("error", reject);
    req.once("close", () => resolve({ status: 0 }));
    req.end();
  });
}

const redirects = new Set([301, 302, 303, 307, 308]);

async function follow(url: string, method: "HEAD" | "GET", signal: AbortSignal): Promise<number> {
  for (let hop = 0; hop <= 3; hop++) {
    const parsed = parseExternalUrl(url);
    if (!parsed.ok) return 0;
    const target = new URL(parsed.url);
    if (target.port) return 0;
    const address = await publicAddress(target.hostname.replace(/^\[|\]$/g, ""), signal);
    if (!address) return 0;
    const { status, location } = await requestHeaders(target, address, method, signal);
    if (!redirects.has(status)) return status;
    if (!location) return 0;
    url = new URL(location, target).href;
  }
  return 0;
}

export async function probeDownloadLink(url: string): Promise<LinkProbeResult> {
  const signal = AbortSignal.timeout(10_000);
  try {
    const head = await follow(url, "HEAD", signal);
    // Manche Anbieter liefern für HEAD abweichende Statuscodes. Als fehlend
    // werten wir ausschließlich eine 404 oder 410 aus einem begrenzten GET.
    const status = [404, 405, 410, 501].includes(head) ? await follow(url, "GET", signal) : head;
    if (status >= 200 && status < 300) return "reachable";
    if (status === 404 || status === 410) return "missing";
  } catch {
    // DNS-, TLS- und Netzwerkfehler sind kein Nachweis für einen defekten Link.
  }
  return "inconclusive";
}

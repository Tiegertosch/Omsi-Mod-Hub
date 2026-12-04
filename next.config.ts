import path from "node:path";
import type { NextConfig } from "next";

const adsenseEnabled = process.env.ADSENSE_ENABLED === "true";
const adOrigins = "https://*.googlesyndication.com https://*.doubleclick.net https://*.googletagservices.com";
const messagingOrigin = "https://fundingchoicesmessages.google.com";

/**
 * Content-Security-Policy ohne Nonces (Next.js-Leitfaden „Without Nonces“):
 * Nonces erzwingen dynamisches Rendern jeder Seite und vertragen sich nicht
 * mit Partial Prerendering. Inline-Skripte bleiben daher erlaubt (Next.js
 * braucht sie für die Hydration). Bei aktivem AdSense sind auch die Hosts
 * für Googles Werbe- und Einwilligungsdienste erlaubt. 'unsafe-eval' nur für `next dev`.
 *
 * Cap (selbst gehostetes CAPTCHA, public/cap): Der Proof-of-Work läuft in Web
 * Workern aus einer blob:-URL und kompiliert WebAssembly. Dafür
 * `worker-src 'self' blob:` und 'wasm-unsafe-eval' (erlaubt nur
 * WebAssembly-Kompilierung, kein eval für JavaScript).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}${adsenseEnabled ? ` ${adOrigins} ${messagingOrigin} https://www.gstatic.com https://*.adtrafficquality.google` : ""}`,
  "worker-src 'self' blob:",
  `style-src 'self' 'unsafe-inline'${adsenseEnabled ? " https://fonts.googleapis.com" : ""}`,
  `img-src 'self' data: blob:${adsenseEnabled ? ` ${adOrigins} ${messagingOrigin} https://www.google.com https://www.gstatic.com https://*.adtrafficquality.google` : ""}`,
  `font-src 'self'${adsenseEnabled ? " https://fonts.gstatic.com" : ""}`,
  `connect-src 'self'${adsenseEnabled ? ` ${adOrigins} ${messagingOrigin} https://www.google.com https://*.adtrafficquality.google` : ""}`,
  `frame-src ${adsenseEnabled ? `${adOrigins} ${messagingOrigin} https://www.google.com https://*.adtrafficquality.google` : "'none'"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Native Module bzw. Treiber mit optionalen nativen Teilen nicht bündeln.
  // capjs-core lädt für die (nicht genutzte) Instrumentierung esbuild dynamisch nach.
  serverExternalPackages: ["sharp", "pg", "capjs-core"],
  experimental: {
    agentUpgrade: "security",
    // Bild-Uploads (max. 5 MB pro Datei) laufen über Server Actions; Standard wäre 1 MB.
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/:locale(de|en)?/appeal",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      // Interne Bereiche nie indexieren (zusätzlich zu robots.txt).
      {
        source: "/:locale(de|en)/:area(dashboard|admin)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default async function config(): Promise<NextConfig> {
  if (process.env.OMSI_LOCAL_E2E === "1") {
    // Der Testbuild lädt dieselbe Übersetzungskonfiguration, braucht aber keinen Nachrichten-Extractor.
    return {
      ...nextConfig,
      distDir: ".test-env/next",
      typescript: { tsconfigPath: ".test-env/tsconfig.json" },
      webpack(config) {
        config.resolve.alias["next-intl/config"] = path.resolve("src/i18n/request.ts");
        config.module.rules.unshift({ test: /globals\.css$/, enforce: "pre", use: "@tailwindcss/turbopack" });
        return config;
      },
    };
  }
  const { default: createNextIntlPlugin } = await import("next-intl/plugin");
  return createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
}

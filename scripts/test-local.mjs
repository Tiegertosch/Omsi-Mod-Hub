import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const [mode, ...filters] = process.argv.slice(2);
const windows = process.platform === "win32";
const testDir = path.join(root, ".test-env");
const nextCli = "node_modules/next/dist/bin/next";
const childProcesses = new Set();
let interrupted = false;

function start(command, args, env = process.env) {
  const child = spawn(command, args, { cwd: root, env, stdio: "inherit", windowsHide: true });
  childProcesses.add(child);
  const done = new Promise((resolve, reject) => {
    child.once("error", (error) => {
      childProcesses.delete(child);
      reject(error);
    });
    child.once("exit", (code, signal) => {
      childProcesses.delete(child);
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(command)} ${args[0]} fehlgeschlagen (${code ?? signal}).`));
    });
  });
  return { child, done };
}

function run(command, args, env) {
  return start(command, args, env).done;
}

function node(args, env) {
  if (interrupted) throw new Error("Testlauf abgebrochen.");
  return run(process.execPath, args, env);
}

function postgres(program) {
  const name = windows ? `${program}.exe` : program;
  const bin = process.env.OMSI_TEST_POSTGRES_BIN ?? (windows ? "C:/Program Files/PostgreSQL/18/bin" : "");
  return bin ? path.join(bin, name) : name;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject).listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

function interrupt() {
  interrupted = true;
  for (const child of childProcesses) child.kill();
}

async function waitForApp(origin, child) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && child.exitCode === null && child.signalCode === null && !interrupted) {
    try {
      const response = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // Next.js startet noch.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Der lokale Testserver wurde nicht erreichbar.");
}

async function main() {
  if (mode && mode !== "--e2e") throw new Error("Verwendung: node scripts/test-local.mjs [--e2e [Playwright-Argumente]]");
  const tempRoot = await mkdtemp(path.join(tmpdir(), "omsi-test-"));
  const data = path.join(tempRoot, "db");
  const passwordFile = path.join(tempRoot, "password");
  const password = randomBytes(24).toString("hex");
  const pgPort = await freePort();
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: `postgresql://omsi_test:${password}@127.0.0.1:${pgPort}/postgres`,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    BETTER_AUTH_TELEMETRY: "false",
    NEXT_PUBLIC_SITE_URL: origin,
    CAP_SECRET: randomBytes(32).toString("hex"),
    MAIL_TRANSPORT: "file",
    DEV_MAIL_DIR: path.join(tempRoot, "mail"),
    E2E_MAIL_DIR: path.join(tempRoot, "mail"),
    E2E_PORT: String(port),
    E2E_PROXY_PORT: String(await freePort()),
    UPLOAD_DIR: path.join(tempRoot, "uploads"),
    PROJECT_REVIEW_REQUIRED: "true",
    MEDIA_STORAGE: "local",
    LINK_CHECK_ENABLED: "false",
    SEED_SAMPLES: "true",
    OMSI_ISOLATED_TEST: "1",
    OMSI_LOCAL_E2E: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    CHROME_LOG_FILE: path.join(tempRoot, "chromium.log"),
  };

  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    console.log("\n==> Isoliertes PostgreSQL");
    await writeFile(passwordFile, `${password}\n`, { mode: 0o600 });
    await run(postgres("initdb"), ["-D", data, "-U", "omsi_test", "--auth=scram-sha-256", `--pwfile=${passwordFile}`, "--no-locale", "--encoding=UTF8", "--no-sync"]);
    await rm(passwordFile);
    await run(postgres("pg_ctl"), ["-D", data, "-l", path.join(tempRoot, "postgres.log"), "-o", `-h 127.0.0.1 -p ${pgPort}`, "-w", "start"]);
    await node(["node_modules/prisma/build/index.js", "generate"], env);
    await node(["node_modules/prisma/build/index.js", "migrate", "deploy"], env);
    await node(["node_modules/tsx/dist/cli.mjs", "prisma/seed.ts"], env);

    console.log("\n==> TypeScript, ESLint und Tests");
    await mkdir(testDir, { recursive: true });
    const tsconfig = path.join(testDir, "tsconfig.json");
    await writeFile(tsconfig, JSON.stringify({
      extends: "../tsconfig.json",
      include: ["../*.ts", "../*.mts", "../src/**/*.ts", "../src/**/*.tsx", "../prisma/**/*.ts", "../scripts/**/*.ts", "../tests/**/*.ts", "./next/types/**/*.ts"],
      exclude: ["../node_modules"],
    }, null, 2));
    await node([nextCli, "typegen"], env);
    await node(["node_modules/typescript/bin/tsc", "--project", tsconfig, "--noEmit", "--incremental", "false"], env);
    await node(["node_modules/eslint/bin/eslint.js", "."], env);
    await node(["node_modules/vitest/vitest.mjs", "run"], env);

    if (mode === "--e2e") {
      console.log("\n==> Lokaler Produktionsbuild und Browser-Tests");
      env.NODE_ENV = "production";
      env.NEXT_FONT_GOOGLE_MOCKED_RESPONSES = path.join(root, "tests/e2e/support/google-fonts.cjs");
      const installedBrowsers = path.join(homedir(), "AppData", "Local", "ms-playwright");
      if (windows && !env.PLAYWRIGHT_BROWSERS_PATH && existsSync(installedBrowsers)) {
        env.PLAYWRIGHT_BROWSERS_PATH = installedBrowsers;
      }
      await node([nextCli, "build", "--webpack"], env);
      const app = start(process.execPath, [nextCli, "start", "-H", "localhost", "-p", String(port)], env);
      // Playwright soll im isolierten Lauf keine eigene Shell zum Stoppen des Servers benötigen.
      const stopped = app.done.catch(() => undefined);
      try {
        await waitForApp(origin, app.child);
        await node(["node_modules/@playwright/test/cli.js", "test", ...filters], { ...env, OMSI_MANAGED_TEST_SERVER: "1" });
      } finally {
        app.child.kill();
        await stopped;
      }
    }
  } finally {
    if (existsSync(path.join(data, "postmaster.pid"))) {
      await run(postgres("pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"]);
    }
    await rm(tempRoot, { recursive: true, force: true, maxRetries: 3 });
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = interrupted ? 130 : 1;
});

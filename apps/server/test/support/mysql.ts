// mysql.ts — a throwaway MySQL for the tests, so they can never reach your real database.
// It runs the mysqld already installed on this machine, with its own data folder (apps/server/.test-mysql)
// on its own free port, reading none of the real server's configuration (--no-defaults).
// Set MYSQLD_PATH if mysqld isn't found, or TEST_DB_HOST / TEST_DB_PORT / TEST_DB_USER / TEST_DB_PASSWORD
// to use a server you started yourself (Docker, CI). Either way, only the database below is ever touched.
import { spawn, spawnSync, type ChildProcess } from "child_process";
import fs from "fs";
import net from "net";
import path from "path";
import mysql from "mysql2/promise";

export const TEST_DB = "criticaltable_test";
const ROOT = path.resolve(__dirname, "../..");

export type DbConfig = { host: string; port: number; user: string; password: string };
export type TestMysql = { config: DbConfig; stop(): Promise<void> };

function findMysqld(): string {
  const dirs = [
    "H:/MySQL/bin",
    "C:/Program Files/MySQL/MySQL Server 8.0/bin", "C:/Program Files/MySQL/MySQL Server 8.4/bin",
    "/usr/sbin", "/usr/bin", "/usr/local/bin", "/opt/homebrew/bin",
    ...(process.env.PATH ?? "").split(path.delimiter),
  ];
  const exe = process.platform === "win32" ? "mysqld.exe" : "mysqld";
  const found = [process.env.MYSQLD_PATH, ...dirs.map(d => path.join(d, exe))].find(p => p && fs.existsSync(p));
  if (!found) throw new Error("mysqld was not found. Set MYSQLD_PATH to it, or TEST_DB_HOST to a test server.");
  return found;
}

const freePort = () => new Promise<number>((ok, no) => {
  const s = net.createServer();
  s.on("error", no);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address() as net.AddressInfo; s.close(() => ok(port)); });
});

/** Asks a test server to shut down; does nothing when it isn't there. */
async function shutdown(config: DbConfig) {
  try {
    const c = await mysql.createConnection({ ...config, connectTimeout: 2000 });
    await c.query("SHUTDOWN").catch(() => {});
    c.destroy();
  } catch { /* not running */ }
}

async function waitUntilUp(config: DbConfig, proc: ChildProcess, log: () => string) {
  for (let i = 0; i < 240; i++) {
    if (proc.exitCode !== null) throw new Error("The test MySQL stopped while starting:\n" + log());
    try { (await mysql.createConnection(config)).destroy(); return; }
    catch { await new Promise(r => setTimeout(r, 250)); }
  }
  throw new Error("The test MySQL didn't start in 60 s:\n" + log());
}

const places = (name: string) => {
  const base = path.join(ROOT, ".test-mysql", name);
  return { base, portFile: path.join(base, "port") };
};
const at = (port: number): DbConfig => ({ host: "127.0.0.1", port, user: "root", password: "" });

/** A run that was killed may have left its server behind, still holding its folder. */
export async function stopLeftoverMysql(name: string) {
  const { portFile } = places(name);
  if (!fs.existsSync(portFile)) return;
  await shutdown(at(Number(fs.readFileSync(portFile, "utf8"))));
  await new Promise(r => setTimeout(r, 1500));
  fs.rmSync(portFile, { force: true });
}

/** Starts (or connects to) the test server. `name` keeps separate uses (unit, e2e) in separate folders. */
export async function startTestMysql(name: string): Promise<TestMysql> {
  if (process.env.TEST_DB_HOST) {
    return {
      config: {
        host: process.env.TEST_DB_HOST, port: Number(process.env.TEST_DB_PORT) || 3306,
        user: process.env.TEST_DB_USER ?? "root", password: process.env.TEST_DB_PASSWORD ?? "",
      },
      stop: async () => {},
    };
  }
  const mysqld = findMysqld();
  const { base, portFile } = places(name);
  const datadir = path.join(base, "data");
  const ready = path.join(base, "ready");

  await stopLeftoverMysql(name);
  if (!fs.existsSync(ready)) {                     // first run on this machine: ~12 s
    fs.rmSync(base, { recursive: true, force: true });
    fs.mkdirSync(base, { recursive: true });
    const r = spawnSync(mysqld, ["--no-defaults", "--initialize-insecure", `--datadir=${datadir}`, "--console"], { encoding: "utf8" });
    if (r.status !== 0) throw new Error("Could not create the test MySQL:\n" + r.stderr);
    fs.writeFileSync(ready, "");
  }

  const port = await freePort();
  fs.writeFileSync(portFile, String(port));
  let log = "";
  const args = ["--no-defaults", `--datadir=${datadir}`, `--port=${port}`, "--bind-address=127.0.0.1", "--mysqlx=OFF",
    "--skip-log-bin", "--innodb-flush-log-at-trx-commit=0", "--console"];
  if (process.platform !== "win32") args.push(`--socket=${path.join(base, "mysql.sock")}`);
  const proc = spawn(mysqld, args, { stdio: ["ignore", "pipe", "pipe"] });
  const keep = (d: Buffer) => { log = (log + d).slice(-4000); };
  proc.stdout!.on("data", keep);
  proc.stderr!.on("data", keep);
  proc.on("error", e => { log += e.message; });
  await waitUntilUp(at(port), proc, () => log);

  return {
    config: at(port),
    async stop() {
      const gone = new Promise(r => proc.once("exit", r));
      await shutdown(at(port));
      const timer = setTimeout(() => proc.kill(), 10_000);
      if (proc.exitCode === null) await gone;
      clearTimeout(timer);
      fs.rmSync(portFile, { force: true });
    },
  };
}

/** Empties the test database; ensureSchema() builds all of it (000 too), as on a new homolog or a reset. */
export async function resetTestDatabase(config: DbConfig) {
  const c = await mysql.createConnection({ ...config, multipleStatements: true });
  await c.query(`DROP DATABASE IF EXISTS ${TEST_DB};
    CREATE DATABASE ${TEST_DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`);
  await c.end();
}

/** A connection to the database of a test server that's running now (for what the app itself would refuse). */
export async function connectToRunning(name: string) {
  const config = process.env.TEST_DB_HOST
    ? (await startTestMysql(name)).config
    : at(Number(fs.readFileSync(places(name).portFile, "utf8")));
  return mysql.createConnection({ ...config, database: TEST_DB });
}

/** Points the server's own configuration at the test database, before any of its code is loaded. */
export function useTestEnv(config: DbConfig) {
  Object.assign(process.env, {
    DOTENV_CONFIG_PATH: path.join(__dirname, "test.env"),   // never read the real .env
    DOTENV_CONFIG_QUIET: "true",
    DB_HOST: config.host, DB_PORT: String(config.port), DB_USER: config.user, DB_PASSWORD: config.password, DB_NAME: TEST_DB,
    JWT_SECRET: "only-for-tests", SESSION_SECRET: "only-for-tests",
    GOOGLE_CLIENT_ID: "test", GOOGLE_CLIENT_SECRET: "test", CLIENT_ID: "test", CLIENT_SECRET: "test", TENANT_ID: "test",
  });
  // no mail server: password-reset mails must not be sent from tests
  for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]) delete process.env[k];
}

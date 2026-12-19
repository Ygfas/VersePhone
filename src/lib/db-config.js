// Konfigurasi koneksi MySQL bersama (app + skrip migrasi).
// process.env menang; kalau kosong, baca verse-web/.env (biar `node scripts/...` jalan tanpa export manual).
// MYSQL_PORT + MYSQL_SSL wajib untuk DB managed (TiDB Cloud, Railway, Azure, dll).
import { existsSync, readFileSync } from "node:fs";

let fileEnv;
function loadFileEnv() {
  if (fileEnv !== undefined) return fileEnv;
  fileEnv = {};
  try {
    const envPath = new URL("../../.env", import.meta.url);
    if (existsSync(envPath)) {
      fileEnv = Object.fromEntries(
        readFileSync(envPath, "utf8")
          .split(/\r?\n/)
          .filter((l) => l && !l.trimStart().startsWith("#") && l.includes("="))
          .map((l) => {
            const i = l.indexOf("=");
            return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
          })
      );
    }
  } catch {
    fileEnv = {};
  }
  return fileEnv;
}

export function env(name, fallback = "") {
  const v = process.env[name];
  // String kosong yang di-set eksplisit (mis. MYSQL_PASSWORD=) tetap menang,
  // supaya bisa menimpa .env ke DB lokal lewat environment.
  if (v !== undefined) return v;
  const f = loadFileEnv()[name];
  return f !== undefined && f !== "" ? f : fallback;
}

function sslConfig() {
  const mode = env("MYSQL_SSL").toLowerCase();
  if (mode !== "true" && mode !== "1" && mode !== "required") return undefined;
  const ssl = {
    minVersion: "TLSv1.2",
    rejectUnauthorized: env("MYSQL_SSL_REJECT_UNAUTHORIZED", "true").toLowerCase() !== "false",
  };
  const caPath = env("MYSQL_SSL_CA");
  if (caPath) ssl.ca = readFileSync(caPath, "utf8");
  return ssl;
}

export function dbConfig(pool = true) {
  const port = Number(env("MYSQL_PORT", "3306"));
  const base = {
    host: env("MYSQL_HOST", "localhost"),
    port: Number.isFinite(port) ? port : 3306,
    user: env("MYSQL_USER"),
    password: env("MYSQL_PASSWORD"),
    database: env("MYSQL_DATABASE"),
    ssl: sslConfig(),
    connectTimeout: 10000,
  };
  if (!pool) return base; // createConnection() tidak menerima opsi khusus pool
  return {
    ...base,
    // Serverless: tiap instance Vercel punya pool sendiri, jangan banyak-banyak.
    connectionLimit: Number(env("MYSQL_CONNECTION_LIMIT", "2")) || 2,
    waitForConnections: true,
    enableKeepAlive: true,
  };
}

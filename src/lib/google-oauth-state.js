// Penyimpanan sementara hasil OAuth Google (state -> sesi).
// Disimpan di MySQL (bukan memori) supaya aman di serverless/Vercel yang
// bisa menjalankan tiap request di instance berbeda.
import pool from "@/lib/db";

const TTL_MS = 10 * 60 * 1000;

let ready;
function ensureTable() {
  if (!ready) {
    ready = pool
      .query(
        `CREATE TABLE IF NOT EXISTS oauth_state (
           state VARCHAR(191) NOT NULL PRIMARY KEY,
           data LONGTEXT NOT NULL,
           exp BIGINT NOT NULL,
           KEY idx_oauth_state_exp (exp)
         ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
      )
      .catch((e) => {
        ready = undefined;
        throw e;
      });
  }
  return ready;
}

export async function saveState(state, data) {
  if (!state) return;
  await ensureTable();
  const now = Date.now();
  const [rows] = await pool.query("SELECT data, exp FROM oauth_state WHERE state = ? LIMIT 1", [state]);
  const existing = rows[0];
  const merged = existing && Number(existing.exp) >= now ? { ...JSON.parse(existing.data), ...data } : data;
  await pool.query(
    `INSERT INTO oauth_state (state, data, exp) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE data = VALUES(data), exp = VALUES(exp)`,
    [state, JSON.stringify(merged), now + TTL_MS]
  );
  await pool.query("DELETE FROM oauth_state WHERE exp < ?", [now]).catch(() => {});
}

export async function peekState(state) {
  if (!state) return null;
  await ensureTable();
  const [rows] = await pool.query("SELECT data, exp FROM oauth_state WHERE state = ? LIMIT 1", [state]);
  const entry = rows[0];
  if (!entry || Number(entry.exp) < Date.now()) return null;
  try {
    return JSON.parse(entry.data);
  } catch {
    return null;
  }
}

export async function takeState(state) {
  if (!state) return null;
  await ensureTable();
  const entry = await peekState(state);
  await pool.query("DELETE FROM oauth_state WHERE state = ?", [state]);
  return entry;
}

import pool from "@/lib/db";

// Rate limit berbasis tabel MySQL: aman di serverless (Vercel) karena state
// tidak disimpan di memori instance.
// ponytail: satu query tulis + satu query baca per percobaan; naikkan ke Redis
// kalau endpoint ini jadi hot path.
export async function rateLimit(key, limit = 5, windowSec = 60, db = pool) {
  const now = Date.now();
  const windowStartMs = Math.floor(now / (windowSec * 1000)) * windowSec * 1000;
  const windowStart = new Date(windowStartMs).toISOString().slice(0, 19).replace("T", " ");

  try {
    await db.query(
      `INSERT INTO auth_rate_limit (rl_key, window_start, hits) VALUES (?, ?, 1)
       ON DUPLICATE KEY UPDATE
         hits = IF(window_start = VALUES(window_start), hits + 1, 1),
         window_start = VALUES(window_start)`,
      [key, windowStart]
    );

    const [[row]] = await db.query("SELECT hits FROM auth_rate_limit WHERE rl_key = ?", [key]);
    const hits = Number(row?.hits || 1);

    return {
      ok: hits <= limit,
      hits,
      retryAfter: Math.ceil((windowStartMs + windowSec * 1000 - now) / 1000),
    };
  } catch (e) {
    // Fail-open: kalau tabel belum dimigrasi / DB sedang down, jangan kunci
    // semua user dari login. Rate limit adalah lapisan tambahan, bukan gerbang utama.
    console.warn("[rate-limit] dilewati:", e.code || e.message);
    return { ok: true, hits: 0, retryAfter: windowSec };
  }
}

export function ipOf(req) {
  const fwd = req.headers.get("x-forwarded-for") || "";
  return fwd.split(",")[0].trim() || req.headers.get("x-real-ip") || "anon";
}

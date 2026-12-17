// Bersihkan data warna kotor di detail_produk (idempoten). Jalankan: node scripts/clean-warna.mjs
import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.trimStart().startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    })
);
const pool = mysql.createPool({ host: env.MYSQL_HOST, user: env.MYSQL_USER, password: env.MYSQL_PASSWORD, database: env.MYSQL_DATABASE });

// Bersihkan data warna kotor di detail_produk (idempoten).
const clean = (s) => String(s).replace(/^\s*warna\s*/i, "").replace(/\s+/g, " ").trim();

const [rows] = await pool.query("SELECT id_detail_produk, warna FROM detail_produk WHERE warna IS NOT NULL");
let changed = 0;
for (const r of rows) {
  const next = clean(r.warna);
  if (next !== r.warna) {
    await pool.query("UPDATE detail_produk SET warna = ? WHERE id_detail_produk = ?", [next, r.id_detail_produk]);
    console.log(`#${r.id_detail_produk}: ${JSON.stringify(r.warna)} -> ${JSON.stringify(next)}`);
    changed++;
  }
}
console.log(`Selesai. ${changed} baris diubah dari ${rows.length}.`);
await pool.end();

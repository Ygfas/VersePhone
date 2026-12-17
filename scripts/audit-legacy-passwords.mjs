// Laporan akun yang password-nya masih plaintext (belum bcrypt).
// Read-only: tidak mengubah apa pun. Jalankan: node scripts/audit-legacy-passwords.mjs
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

const pool = mysql.createPool({
  host: env.MYSQL_HOST,
  user: env.MYSQL_USER,
  password: env.MYSQL_PASSWORD,
  database: env.MYSQL_DATABASE,
});

const [rows] = await pool.query(
  `SELECT id_user, username, email, role,
          CASE WHEN password LIKE '$2%' AND CHAR_LENGTH(password) = 60 THEN 1 ELSE 0 END AS hashed
     FROM user
    ORDER BY id_user`
);

const legacy = rows.filter((r) => !r.hashed);
console.log(`total akun: ${rows.length}, ter-hash: ${rows.length - legacy.length}, plaintext: ${legacy.length}`);
if (legacy.length) {
  console.log("akun yang perlu login ulang agar ter-hash otomatis:");
  for (const r of legacy) console.log(`  #${r.id_user} ${r.username} <${r.email}> role=${r.role || "user"}`);
}

await pool.end();

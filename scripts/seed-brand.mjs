// Seed logo brand ke tabel `brand` dari asset verse-mobile (idempoten).
// Jalankan: node scripts/seed-brand.mjs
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

// nama brand di DB -> file logo di verse-mobile/assets/brand
const LOGO_FILE = {
  Apple: "iphone.jpg",
  Samsung: "samsung.jpg",
  Xiaomi: "xiaomi.jpg",
  Vivo: "vivo.jpg",
  Oppo: "oppo.jpg",
  Realme: "realme.jpg",
  Poco: "poco.png",
  Tecno: "tecno.jpg",
  Infinix: "infinix.jpg",
  IQOO: "iqoo.jpg",
};

const pool = mysql.createPool({
  host: env.MYSQL_HOST,
  user: env.MYSQL_USER,
  password: env.MYSQL_PASSWORD,
  database: env.MYSQL_DATABASE,
});

const [[{ n }]] = await pool.query(
  "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'brand'"
);
if (Number(n) === 0) {
  console.error("Tabel brand belum ada. Jalankan dulu: node scripts/migrate-web.mjs");
  process.exit(1);
}

for (const [nama, file] of Object.entries(LOGO_FILE)) {
  const logo = readFileSync(new URL(`../../verse-mobile/assets/brand/${file}`, import.meta.url));
  const [rows] = await pool.query("SELECT id_brand, logo FROM brand WHERE LOWER(nama) = LOWER(?)", [nama]);
  if (rows.length === 0) {
    await pool.query("INSERT INTO brand (nama, logo) VALUES (?, ?)", [nama, logo]);
    console.log("insert", nama);
  } else if (!rows[0].logo) {
    await pool.query("UPDATE brand SET logo = ? WHERE id_brand = ?", [logo, rows[0].id_brand]);
    console.log("update logo", nama);
  } else {
    console.log("ok", nama);
  }
}

await pool.end();

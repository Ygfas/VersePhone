// Migrasi skema tambahan verse-web (idempoten — aman dijalankan berulang).
// Jalankan: node scripts/migrate-web.mjs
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

const statements = [
  `CREATE TABLE IF NOT EXISTS auth_rate_limit (
     rl_key VARCHAR(191) NOT NULL PRIMARY KEY,
     window_start DATETIME NOT NULL,
     hits INT NOT NULL DEFAULT 1
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS cart_item (
     id_cart INT AUTO_INCREMENT PRIMARY KEY,
     id_user INT NOT NULL,
     id_detail_produk INT NOT NULL,
     qty INT NOT NULL DEFAULT 1,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
     UNIQUE KEY uniq_user_variant (id_user, id_detail_produk),
     KEY idx_cart_user (id_user)
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS wishlist (
     id_user INT NOT NULL,
     id_produk INT NOT NULL,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     PRIMARY KEY (id_user, id_produk)
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS order_item (
     id_item INT AUTO_INCREMENT PRIMARY KEY,
     id_transaksi INT NOT NULL,
     id_detail_produk INT NOT NULL,
     qty INT NOT NULL DEFAULT 1,
     harga DECIMAL(15,2) NOT NULL DEFAULT 0,
     KEY idx_order_item_trx (id_transaksi)
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS brand (
     id_brand INT AUTO_INCREMENT PRIMARY KEY,
     nama VARCHAR(150) NOT NULL,
     logo MEDIUMBLOB NULL,
     UNIQUE KEY uniq_brand_nama (nama)
   ) ENGINE=InnoDB`,
];

for (const sql of statements) {
  await pool.query(sql);
  console.log("OK:", sql.split("\n")[0].trim());
}

const indexes = [
  ["transaksi", "idx_transaksi_user", "CREATE INDEX idx_transaksi_user ON transaksi (id_user)"],
  ["review_produk", "idx_review_produk", "CREATE INDEX idx_review_produk ON review_produk (id_produk)"],
];

for (const [table, index, ddl] of indexes) {
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?`,
    [table, index]
  );
  if (Number(n) === 0) {
    await pool.query(ddl).catch((e) => console.log("SKIP:", index, e.code || e.message));
    console.log("index", index, ":", Number(n) === 0 ? "dibuat" : "sudah ada");
  } else {
    console.log("index", index, ": sudah ada");
  }
}

// Kolom versi token untuk revoke sesi (logout / reset password).
{
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'user' AND column_name = 'token_version'`
  );
  if (Number(n) === 0) {
    await pool.query("ALTER TABLE `user` ADD COLUMN token_version INT NOT NULL DEFAULT 0");
    console.log("kolom user.token_version : dibuat");
  } else {
    console.log("kolom user.token_version : sudah ada");
  }
}

await pool.end();

// Migrasi skema tambahan verse-web (idempoten — aman dijalankan berulang).
// Jalankan: node scripts/migrate-web.mjs
import mysql from "mysql2/promise";
import { dbConfig } from "../src/lib/db-config.js";

const pool = mysql.createPool(dbConfig());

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

// Kolom blob foto profil (aman di serverless/Vercel, tanpa filesystem).
for (const [col, ddl] of [
  ["foto_profile_blob", "ALTER TABLE `user` ADD COLUMN foto_profile_blob LONGBLOB NULL"],
  ["foto_profile_mime", "ALTER TABLE `user` ADD COLUMN foto_profile_mime VARCHAR(30) NULL"],
]) {
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'user' AND column_name = ?`,
    [col]
  );
  if (Number(n) === 0) {
    await pool.query(ddl);
    console.log(`kolom user.${col} : dibuat`);
  } else {
    console.log(`kolom user.${col} : sudah ada`);
  }
}

// Kolom blob foto ulasan.
for (const [col, ddl] of [
  ["foto_blob", "ALTER TABLE review_produk ADD COLUMN foto_blob LONGBLOB NULL"],
  ["foto_mime", "ALTER TABLE review_produk ADD COLUMN foto_mime VARCHAR(30) NULL"],
]) {
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'review_produk' AND column_name = ?`,
    [col]
  );
  if (Number(n) === 0) {
    await pool.query(ddl);
    console.log(`kolom review_produk.${col} : dibuat`);
  } else {
    console.log(`kolom review_produk.${col} : sudah ada`);
  }
}

// State OAuth Google (pengganti Map di memori; aman lintas instance serverless).
await pool.query(`CREATE TABLE IF NOT EXISTS oauth_state (
  state VARCHAR(191) NOT NULL PRIMARY KEY,
  data LONGTEXT NOT NULL,
  exp BIGINT NOT NULL,
  KEY idx_oauth_state_exp (exp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
console.log("tabel oauth_state : siap");

await pool.end();

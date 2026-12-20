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

// Kategori produk: tabel, kolom produk.id_kategori, seed 4 kategori, backfill produk lama,
// dan RAM '-' untuk produk non-HP.
await pool.query(`CREATE TABLE IF NOT EXISTS kategori (
  id_kategori INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(50) NOT NULL,
  slug VARCHAR(60) NOT NULL,
  deskripsi VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_kategori_nama (nama),
  UNIQUE KEY uniq_kategori_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
console.log("tabel kategori : siap");

{
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'produk' AND column_name = 'id_kategori'`
  );
  if (Number(n) === 0) {
    await pool.query("ALTER TABLE produk ADD COLUMN id_kategori INT NULL");
    const [[{ ni }]] = await pool.query(
      `SELECT COUNT(*) AS ni FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'produk' AND index_name = 'idx_produk_kategori'`
    );
    if (Number(ni) === 0) {
      await pool.query("CREATE INDEX idx_produk_kategori ON produk (id_kategori)");
    }
    console.log("kolom produk.id_kategori : dibuat");
  } else {
    console.log("kolom produk.id_kategori : sudah ada");
  }
}

for (const [nama, slug, deskripsi] of [
  ["Handphone", "handphone", "Smartphone dan ponsel layar sentuh."],
  ["Perangkat Seluler Lain", "perangkat-seluler-lain", "Tablet, smartwatch, dan perangkat seluler lainnya."],
  ["Aksesoris", "aksesoris", "Charger, casing, kabel, power bank, dan pelengkap gadget."],
  ["Alat Elektronik", "alat-elektronik", "TV, audio, laptop, dan peralatan elektronik."],
]) {
  await pool.query(
    "INSERT IGNORE INTO kategori (nama, slug, deskripsi) VALUES (?, ?, ?)",
    [nama, slug, deskripsi]
  );
}

await pool.query(
  `UPDATE produk SET id_kategori = (SELECT id_kategori FROM kategori WHERE slug = 'handphone')
    WHERE id_kategori IS NULL`
);

{
  const [[{ ramType }]] = await pool.query(
    `SELECT COLUMN_TYPE AS ramType FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'detail_produk' AND column_name = 'RAM'`
  );
  if (ramType && !String(ramType).includes("'-'")) {
    await pool.query(
      "ALTER TABLE detail_produk MODIFY RAM ENUM('3','4','6','8','12','16','32','-') NOT NULL"
    );
    console.log("detail_produk.RAM : tambah '-'");
  } else {
    console.log("detail_produk.RAM : sudah ada '-'");
  }
}
console.log("kategori produk : siap");

// Harga resmi (mis. Rp 24.499.000) butuh 3 desimal dalam satuan juta
// (24.499), jadi kolom harga dinaikkan presisinya dari DECIMAL(12,2).
{
  const [[{ t }]] = await pool.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'detail_produk' AND column_name = 'harga'`
  );
  if (t && !String(t).includes(",3)")) {
    await pool.query("ALTER TABLE detail_produk MODIFY harga DECIMAL(12,3) NOT NULL DEFAULT 0.000");
    console.log("detail_produk.harga : presisi 3 desimal");
  } else {
    console.log("detail_produk.harga : presisi 3 desimal sudah ada");
  }
}

// Satu produk bisa punya beberapa varian (baris detail_produk) per RAM/ROM.
// Unik per (id_produk, RAM, ROM) supaya varian tidak dobel.
{
  const [[{ n }]] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND table_name = 'detail_produk' AND index_name = 'uniq_detail_varian'`
  );
  if (Number(n) === 0) {
    await pool.query("CREATE UNIQUE INDEX uniq_detail_varian ON detail_produk (id_produk, RAM, ROM)");
    console.log("index uniq_detail_varian : dibuat");
  } else {
    console.log("index uniq_detail_varian : sudah ada");
  }
}

await pool.end();

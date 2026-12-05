import mysql from "mysql2/promise";

const c = await mysql.createConnection({
  host: (process.env.MYSQL_HOST || "").trim(),
  user: (process.env.MYSQL_USER || "").trim(),
  password: (process.env.MYSQL_PASSWORD || "").trim(),
  database: (process.env.MYSQL_DATABASE || "").trim(),
});

// Ulasan produk: satu ulasan per user per produk (bisa diperbarui).
await c.query(`
  CREATE TABLE IF NOT EXISTS review_produk (
    id_review INT NOT NULL AUTO_INCREMENT,
    id_produk INT NOT NULL,
    id_user INT NOT NULL,
    rating TINYINT NOT NULL,
    komentar TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id_review),
    UNIQUE KEY uniq_user_produk (id_produk, id_user),
    KEY idx_review_produk (id_produk)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
`);

// Ulasan aplikasi: satu ulasan per user.
await c.query(`
  CREATE TABLE IF NOT EXISTS review_aplikasi (
    id_review INT NOT NULL AUTO_INCREMENT,
    id_user INT NOT NULL,
    rating TINYINT NOT NULL,
    komentar TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id_review),
    UNIQUE KEY uniq_review_aplikasi_user (id_user)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
`);

for (const t of ["review_produk", "review_aplikasi"]) {
  const [d] = await c.query("SHOW CREATE TABLE `" + t + "`");
  console.log("OK:", t);
  console.log(d[0]["Create Table"].split("\n")[0], "...");
  const [n] = await c.query("SELECT COUNT(*) c FROM `" + t + "`");
  console.log("rows:", n[0].c);
}
await c.end();

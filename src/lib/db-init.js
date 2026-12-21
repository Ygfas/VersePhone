import pool from "@/lib/db";
import { jakartaNowSql } from "@/lib/payment-sync";

let initPromise = null;

export async function ensureAdminTables() {
  if (!initPromise) {
    initPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS store_settings (
          id INT NOT NULL PRIMARY KEY,
          store_name VARCHAR(120) NOT NULL,
          store_address TEXT NOT NULL,
          store_phone VARCHAR(40) NOT NULL,
          receipt_footer TEXT NOT NULL,
          receipt_width_mm INT NOT NULL DEFAULT 58,
          tax_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
          updated_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_audit_log (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          actor_id INT NULL,
          actor_name VARCHAR(100) NOT NULL,
          action VARCHAR(60) NOT NULL,
          entity VARCHAR(60) NOT NULL,
          entity_id VARCHAR(80) NOT NULL,
          detail TEXT NULL,
          created_at DATETIME NOT NULL,
          INDEX idx_audit_created (created_at),
          INDEX idx_audit_entity (entity, entity_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_notification_reads (
          id_user INT NOT NULL,
          notif_key VARCHAR(120) NOT NULL,
          read_at DATETIME NOT NULL,
          PRIMARY KEY (id_user, notif_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Status baca notifikasi sisi pembeli (sinkron lintas perangkat)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_notification_reads (
          id_user INT NOT NULL,
          notif_key VARCHAR(120) NOT NULL,
          read_at DATETIME NOT NULL,
          PRIMARY KEY (id_user, notif_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Token push HP (ExpoPushToken) — tujuan notifikasi dari dashboard admin
      await pool.query(`
        CREATE TABLE IF NOT EXISTS push_tokens (
          token VARCHAR(191) NOT NULL PRIMARY KEY,
          id_user INT NULL,
          platform VARCHAR(10) NOT NULL DEFAULT 'android',
          updated_at DATETIME NOT NULL,
          INDEX idx_push_user (id_user)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Metode bayar & jumlah unit per transaksi. Dulu hanya tersimpan sebagai
      // JSON di pembayaran.bukti_pembayaran, jadi dashboard/riwayat pembeli
      // tidak bisa menampilkannya tanpa menarik blob gambar.
      await pool.query(
        `ALTER TABLE transaksi
           ADD COLUMN IF NOT EXISTS metode VARCHAR(20) NULL,
           ADD COLUMN IF NOT EXISTS qty INT NOT NULL DEFAULT 1`
      );

      // Voucher belanja: kode, diskon, masa berlaku, kuota. Divalidasi ulang di
      // server saat checkout — kode dari aplikasi tidak pernah dipercaya.
      await pool.query(`
        CREATE TABLE IF NOT EXISTS voucher (
          id_voucher INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          kode VARCHAR(30) NOT NULL UNIQUE,
          tipe ENUM('nominal','persen') NOT NULL DEFAULT 'nominal',
          nilai DECIMAL(14,2) NOT NULL,
          min_belanja DECIMAL(14,2) NOT NULL DEFAULT 0,
          maks_diskon DECIMAL(14,2) NULL,
          mulai DATE NOT NULL,
          berakhir DATE NOT NULL,
          kuota INT NULL,
          terpakai INT NOT NULL DEFAULT 0,
          aktif TINYINT(1) NOT NULL DEFAULT 1,
          created_at DATETIME NOT NULL,
          updated_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Voucher gratis ongkir + reset harian per pelanggan: tipe 'ongkir' dan
      // tabel klaim harian (1 baris per voucher + pelanggan + tanggal).
      await pool.query(
        `ALTER TABLE voucher
           MODIFY COLUMN tipe ENUM('nominal','persen','ongkir') NOT NULL DEFAULT 'nominal',
           ADD COLUMN IF NOT EXISTS reset_harian TINYINT(1) NOT NULL DEFAULT 0`
      );

      await pool.query(`
        CREATE TABLE IF NOT EXISTS voucher_klaim (
          id_voucher INT NOT NULL,
          id_user INT NOT NULL,
          tanggal DATE NOT NULL,
          id_transaksi INT NULL,
          created_at DATETIME NOT NULL,
          PRIMARY KEY (id_voucher, id_user, tanggal)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Pengumuman admin: selalu tersimpan supaya tetap muncul di daftar
      // notifikasi aplikasi walau push ke HP tidak terkirim (Expo Go / HP
      // yang belum mengizinkan notifikasi).
      await pool.query(`
        CREATE TABLE IF NOT EXISTS pengumuman (
          id_pengumuman INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          title VARCHAR(80) NOT NULL,
          body VARCHAR(220) NOT NULL,
          route VARCHAR(120) NOT NULL DEFAULT '/notifikasi',
          created_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Voucher yang dipakai + nomor resi pengiriman ikut tersimpan di transaksi
      // supaya riwayat pembeli bisa menampilkan potongan dan resi tanpa hitung ulang.
      await pool.query(
        `ALTER TABLE transaksi
           ADD COLUMN IF NOT EXISTS voucher VARCHAR(30) NULL,
           ADD COLUMN IF NOT EXISTS diskon DECIMAL(14,2) NOT NULL DEFAULT 0,
           ADD COLUMN IF NOT EXISTS resi VARCHAR(60) NULL,
           ADD COLUMN IF NOT EXISTS total_bayar DECIMAL(14,2) NULL`
      );

      // Foto bukti ulasan + status moderasi. Baris lama dianggap disetujui;
      // ulasan baru dengan foto masuk 'pending' sampai ditinjau admin.
      await pool.query(
        `ALTER TABLE review_produk
           ADD COLUMN IF NOT EXISTS foto VARCHAR(255) NULL,
           ADD COLUMN IF NOT EXISTS status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved'`
      );

      // Deskripsi panjang produk (teks penjelasan di halaman detail).
      await pool.query(
        `ALTER TABLE produk
           ADD COLUMN IF NOT EXISTS deskripsi LONGTEXT NULL`
      );


      await pool
        .query(
          `UPDATE transaksi t
             JOIN pembayaran p ON p.id_pembayaran = t.id_pembayaran
              SET t.metode = LEFT(JSON_UNQUOTE(JSON_EXTRACT(CAST(p.bukti_pembayaran AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_general_ci, '$.payment_type')), 20)
            WHERE t.metode IS NULL
              AND HEX(SUBSTRING(p.bukti_pembayaran, 1, 1)) = '7B'
              AND JSON_VALID(CAST(p.bukti_pembayaran AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_general_ci)`
        )
        .catch((e) => console.warn("[db-init] backfill metode dilewati:", e.message));

      const [rows] = await pool.query("SELECT id FROM store_settings WHERE id = 1 LIMIT 1");
      if (rows.length === 0) {
        await pool.query(
          `INSERT INTO store_settings
            (id, store_name, store_address, store_phone, receipt_footer, receipt_width_mm, tax_percent, updated_at)
           VALUES (1, ?, ?, ?, ?, 58, 0.00, ?)`,
          [
            "VersePhone Store",
            "Jl. Teknologi Digital No. 88, Jakarta Selatan",
            "0812-0000-8888",
            "Terima kasih telah berbelanja di VersePhone. Garansi resmi berlaku sesuai kartu garansi.",
            jakartaNowSql(),
          ]
        );
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function logAdminAudit(dbOrConn, { actor, action, entity, entityId, detail }) {
  try {
    await ensureAdminTables();
    await dbOrConn.query(
      `INSERT INTO admin_audit_log (actor_id, actor_name, action, entity, entity_id, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        actor?.id_user ?? null,
        actor?.username || "admin",
        String(action || "UPDATE"),
        String(entity || "system"),
        String(entityId ?? "-"),
        detail ? String(detail) : null,
        jakartaNowSql(),
      ]
    );
  } catch (err) {
    console.error("[admin_audit_log] gagal mencatat:", err.message);
  }
}

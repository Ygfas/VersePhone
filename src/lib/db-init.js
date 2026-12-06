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

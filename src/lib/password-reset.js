import crypto from "crypto";
import { getSecret } from "./auth-token.js";
import pool from "@/lib/db";

let tableReady = false;

export async function ensurePasswordResetTable() {
  if (tableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_reset_otp (
      id INT AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(50) NOT NULL,
      id_user INT NOT NULL,
      otp_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      used TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  tableReady = true;
}

export function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

export function hashOtp(email, code) {
  // Pakai getSecret yang sama dengan token sesi: di produksi wajib AUTH_SECRET,
  // tanpa fallback hardcoded yang bisa ditebak.
  return crypto
    .createHmac("sha256", getSecret())
    .update(`${String(email).toLowerCase()}:${code}`)
    .digest("hex");
}

// 10 menit dalam format DATETIME lokal server (MariaDB tanpa timezone).
export function otpExpiry() {
  const d = new Date(Date.now() + 10 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

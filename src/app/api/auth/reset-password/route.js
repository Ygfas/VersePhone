import crypto from "crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import pool from "@/lib/db";
import { ensurePasswordResetTable, hashOtp } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

// POST { email, otp, newPassword } -> verifikasi kode OTP lalu simpan password baru.
export async function POST(request) {
  try {
    const { email, otp, newPassword } = await request.json();
    const target = String(email || "").trim().toLowerCase();
    const code = String(otp || "").replace(/\D/g, "");

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target) || code.length !== 6) {
      return NextResponse.json({ error: "Email atau kode OTP tidak valid." }, { status: 400 });
    }

    const password = String(newPassword || "");
    if (password.length < 8 || !/\d/.test(password)) {
      return NextResponse.json(
        { error: "Password minimal 8 karakter dan mengandung angka." },
        { status: 400 }
      );
    }

    await ensurePasswordResetTable();

    const [rows] = await pool.query(
      `SELECT id, id_user, otp_hash, attempts
         FROM password_reset_otp
        WHERE email = ? AND used = 0 AND expires_at > NOW()
        ORDER BY id DESC LIMIT 1`,
      [target]
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "Kode OTP sudah kedaluwarsa. Minta kode baru." },
        { status: 410 }
      );
    }

    const row = rows[0];
    await pool.query("UPDATE password_reset_otp SET attempts = attempts + 1 WHERE id = ?", [row.id]);

    const expected = Buffer.from(row.otp_hash, "hex");
    const actual = Buffer.from(hashOtp(target, code), "hex");
    const match = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

    if (!match) {
      const sisa = Math.max(0, 4 - Number(row.attempts || 0));
      const pesan = sisa > 0
        ? `Kode OTP salah. Sisa percobaan: ${sisa}.`
        : "Terlalu banyak percobaan. Minta kode OTP baru.";
      return NextResponse.json({ error: pesan }, { status: 401 });
    }

    const hash = await bcrypt.hash(password, 10);
    // Naikkan token_version: semua sesi lama otomatis tidak sah setelah reset.
    try {
      await pool.query("UPDATE user SET password = ?, token_version = token_version + 1 WHERE id_user = ?", [hash, row.id_user]);
    } catch (e) {
      if (e.code !== "ER_BAD_FIELD_ERROR") throw e;
      await pool.query("UPDATE user SET password = ? WHERE id_user = ?", [hash, row.id_user]);
    }
    await pool.query("UPDATE password_reset_otp SET used = 1 WHERE id = ?", [row.id]);
    await pool.query("DELETE FROM password_reset_otp WHERE email = ? AND id <> ?", [target, row.id]);

    return NextResponse.json({ message: "Password berhasil diperbarui. Silakan login." }, { status: 200 });
  } catch (error) {
    console.error("POST /api/auth/reset-password Error:", error.message);
    return NextResponse.json({ error: "Gagal memperbarui password." }, { status: 500 });
  }
}

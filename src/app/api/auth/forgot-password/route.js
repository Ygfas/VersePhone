import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { sendPasswordOtpEmail } from "@/lib/mailer";
import { ensurePasswordResetTable, generateOtp, hashOtp, otpExpiry } from "@/lib/password-reset";
import { ipOf, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// POST { email } -> kirim kode OTP 6 digit ke email terdaftar (berlaku 10 menit).
export async function POST(request) {
  try {
    const { email } = await request.json();
    const target = String(email || "").trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      return NextResponse.json({ error: "Format email tidak valid." }, { status: 400 });
    }

    const rl = await rateLimit(`forgot:${ipOf(request)}`, 3, 600);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Terlalu banyak permintaan reset. Coba lagi nanti." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } }
      );
    }

    await ensurePasswordResetTable();

    const [users] = await pool.query(
      "SELECT id_user, email FROM user WHERE LOWER(email) = ? LIMIT 1",
      [target]
    );

    if (users.length === 0) {
      return NextResponse.json({ error: "Email belum terdaftar." }, { status: 404 });
    }

    const user = users[0];
    const code = generateOtp();

    // Satu kode aktif per email: hapus kode lama supaya tidak bisa dipakai lagi.
    await pool.query("DELETE FROM password_reset_otp WHERE email = ?", [target]);
    await pool.query(
      "INSERT INTO password_reset_otp (email, id_user, otp_hash, expires_at) VALUES (?, ?, ?, ?)",
      [target, user.id_user, hashOtp(target, code), otpExpiry()]
    );

    const sent = await sendPasswordOtpEmail(target, code);

    if (!sent) {
      // SMTP belum diisi: jangan gagalkan alur, tampilkan kode di server (dev)
      // dan di response HANYA saat bukan production agar bisa dites langsung.
      if (process.env.NODE_ENV !== "production") console.log(`[OTP] ${target} -> ${code}`);
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { error: "Email pengirim belum dikonfigurasi. Hubungi admin." },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          message: "Kode OTP dibuat, tetapi email gagal dikirim. Kode ditampilkan untuk mode development.",
          expiresInMinutes: 10,
          devOtp: code,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { message: `Kode OTP sudah dikirim ke ${target}.`, expiresInMinutes: 10 },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/auth/forgot-password Error:", error.message);
    return NextResponse.json({ error: "Gagal mengirim kode OTP." }, { status: 500 });
  }
}

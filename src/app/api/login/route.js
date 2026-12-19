// app/api/login/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers"; // Ditambahkan untuk mengatur session cookie
import { signAuthToken } from "@/lib/admin-auth";
import { sessionCookieOptions } from "@/lib/auth-token";
import { ipOf, rateLimit } from "@/lib/rate-limit";

export async function POST(request) {
  try {
    const { emailOrUsername, password } = await request.json();

    if (!emailOrUsername || !password) {
      return NextResponse.json(
        { message: "Email/Username dan password wajib diisi!" },
        { status: 400 }
      );
    }

    const rl = await rateLimit(`login:${ipOf(request)}`, 5, 60);
    if (!rl.ok) {
      return NextResponse.json(
        { message: "Terlalu banyak percobaan login. Coba lagi sebentar lagi." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } }
      );
    }

    const identifier = emailOrUsername.trim().toLowerCase();

    // Cari berdasarkan email ATAU username
    const [users] = await pool.query(
      "SELECT * FROM user WHERE email = ? OR username = ?",
      [identifier, identifier]
    );

    if (users.length === 0) {
      return NextResponse.json(
        { message: "Email atau Username tidak ditemukan." },
        { status: 401 }
      );
    }

    const user = users[0];
    let isPasswordValid = false;

    // Deteksi jika password merupakan Bcrypt hash
    const isBcryptHash =
      user.password.startsWith("$2") && user.password.length === 60;

    if (isBcryptHash) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    } else {
      // Fallback akun lama (password masih plaintext di DB). Begitu cocok,
      // langsung di-hash dan disimpan ulang: setelah user ini login sekali,
      // baris tersebut tidak lagi menyimpan kredensial plaintext.
      isPasswordValid = password === user.password;

      if (isPasswordValid) {
        try {
          const upgraded = await bcrypt.hash(password, 10);
          await pool.query("UPDATE `user` SET password = ? WHERE id_user = ?", [
            upgraded,
            user.id_user,
          ]);
          console.log(`[login] password akun lama di-hash ulang (id_user=${user.id_user})`);
        } catch (e) {
          console.warn("[login] gagal rehash password lama:", e.message);
        }
      }
    }

    if (!isPasswordValid) {
      return NextResponse.json(
        { message: "Password yang Anda masukkan salah." },
        { status: 401 }
      );
    }

    // --- PROSES PEMBUATAN SESSION ---
    // Menyusun data user yang aman untuk disimpan di cookie (Hindari menyimpan password!)
    const userData = {
      id_user: user.id_user, // Sesuaikan dengan nama kolom primary key di tabel user Anda
      username: user.username,
      email: user.email,
      foto_profile: user.foto_profile || null,
      role: (user.role || 'user').toLowerCase(),
    };

    // Cookie httpOnly berisi token bertanda tangan (bukan JSON polos) supaya
    // tidak bisa dipalsukan dari browser dan tetap bisa diverifikasi server.
    const token = signAuthToken({ ...userData, token_version: user.token_version });

    const cookieStore = await cookies();
    cookieStore.set("user_session", token, sessionCookieOptions());

    return NextResponse.json(
      {
        role: (user.role || 'user').toLowerCase(),
        user: userData, // Mengembalikan data user ke client untuk update state UI profil
        token,
        message: "Login berhasil!",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Login Error:", error);
    return NextResponse.json(
      { message: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}

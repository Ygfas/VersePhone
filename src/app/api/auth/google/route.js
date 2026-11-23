// app/api/auth/google/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { OAuth2Client } from "google-auth-library";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;

export async function POST(request) {
  try {
    const body = await request.json();
    let { idToken, code } = body;

    if (!idToken && !code) {
      return NextResponse.json(
        { message: "Google ID token atau code wajib dikirim!" },
        { status: 400 }
      );
    }

    if (!GOOGLE_CLIENT_ID) {
      console.error("GOOGLE_CLIENT_ID tidak dikonfigurasi di server");
      return NextResponse.json(
        { message: "Konfigurasi Google Auth belum lengkap di server." },
        { status: 500 }
      );
    }

    const client = new OAuth2Client(
      GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      "postmessage"
    );

    if (code && !idToken) {
      const { tokens } = await client.getToken(code);
      idToken = tokens.id_token;
    }

    if (!idToken) {
      return NextResponse.json(
        { message: "Gagal mendapatkan ID token dari Google." },
        { status: 400 }
      );
    }

    // Verifikasi ID token dengan Google
    const ticket = await client.verifyIdToken({
      idToken,
      audience: GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture, email_verified } = payload;

    if (!email_verified) {
      return NextResponse.json(
        { message: "Email Google belum diverifikasi." },
        { status: 400 }
      );
    }

    // Cek apakah user sudah ada berdasarkan email atau google_id
    const [users] = await pool.query(
      "SELECT * FROM user WHERE email = ? OR google_id = ?",
      [email.toLowerCase(), googleId]
    );

    let user;
    if (users.length > 0) {
      user = users[0];
      // Update google_id jika belum ada (link akun existing)
      if (!user.google_id) {
        await pool.query("UPDATE user SET google_id = ? WHERE id_user = ?", [
          googleId,
          user.id_user,
        ]);
        user.google_id = googleId;
      }
    } else {
      // Buat user baru dari Google
      const cleanEmail = email.trim().toLowerCase();
      const cleanUsername = name
        .replace(/\s+/g, "")
        .toLowerCase()
        .substring(0, 50);

      // Cek username unik, tambahkan suffix jika perlu
      let finalUsername = cleanUsername;
      let counter = 1;
      while (true) {
        const [existing] = await pool.query(
          "SELECT id_user FROM user WHERE username = ?",
          [finalUsername]
        );
        if (existing.length === 0) break;
        finalUsername = `${cleanUsername}${counter}`;
        counter++;
      }

      const [result] = await pool.query(
        `INSERT INTO user (username, password, no_hp, email, role, google_id, foto_profil)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          finalUsername,
          "", // password kosong untuk akun Google-only
          "", // no_hp kosong
          cleanEmail,
          "user",
          googleId,
          picture || null,
        ]
      );

      user = {
        id_user: result.insertId,
        username: finalUsername,
        email: cleanEmail,
        role: "user",
        google_id: googleId,
        foto_profil: picture,
      };
    }

    // Buat session cookie
    const userData = {
      id_user: user.id_user,
      username: user.username,
      email: user.email,
      role: (user.role || 'user').toLowerCase(),
      foto_profil: user.foto_profil,
    };

    const cookieStore = await cookies();
    cookieStore.set("user_session", JSON.stringify(userData), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30, // 30 hari
      path: "/",
    });

    return NextResponse.json(
      {
        role: (user.role || 'user').toLowerCase(),
        user: userData,
        message: "Login dengan Google berhasil!",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Google Auth Error:", error);
    return NextResponse.json(
      { message: "Gagal autentikasi dengan Google.", details: error.message },
      { status: 500 }
    );
  }
}
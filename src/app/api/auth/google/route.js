// app/api/auth/google/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { cookies } from "next/headers";
import { OAuth2Client } from "google-auth-library";
import { signAuthToken } from "@/lib/admin-auth";
import { sessionCookieOptions } from "@/lib/auth-token";
import { peekState, saveState } from "@/lib/google-oauth-state";

const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_WEB_CLIENT_ID ||
  "56321620017-eejcdjdqm6i4ln0jlf7pc4ecmlrj8hf1.apps.googleusercontent.com";

export async function POST(request) {
  try {
    const { idToken, state } = await request.json();

    if (!idToken) {
      return NextResponse.json(
        { message: "Google ID token wajib dikirim!" },
        { status: 400 }
      );
    }

    // Verifikasi tanda tangan id_token dengan kunci publik Google (tanpa secret).
    const client = new OAuth2Client(GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken,
      audience: GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { email, name, email_verified } = payload;

    if (!email || !email_verified) {
      return NextResponse.json(
        { message: "Email Google belum diverifikasi." },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    // Tabel user tidak punya kolom google_id, jadi akun dicocokkan lewat email.
    const [users] = await pool.query("SELECT * FROM user WHERE email = ?", [cleanEmail]);

    let user;
    if (users.length > 0) {
      user = users[0];
    } else {
      const baseName =
        (name || cleanEmail.split("@")[0])
          .replace(/[^a-zA-Z0-9]/g, "")
          .toLowerCase()
          .substring(0, 40) || "pengguna";

      let finalUsername = baseName;
      let counter = 1;
      while (true) {
        const [existing] = await pool.query(
          "SELECT id_user FROM user WHERE username = ?",
          [finalUsername]
        );
        if (existing.length === 0) break;
        finalUsername = `${baseName}${counter}`;
        counter += 1;
      }

      const [result] = await pool.query(
        `INSERT INTO user (username, password, no_hp, email, role)
         VALUES (?, ?, ?, ?, ?)`,
        [
          finalUsername,
          "", // akun Google belum punya password lokal
          "",
          cleanEmail,
          "user",
        ]
      );

      user = {
        id_user: result.insertId,
        username: finalUsername,
        email: cleanEmail,
        role: "user",
      };
    }

    const userData = {
      id_user: user.id_user,
      username: user.username,
      email: user.email,
      role: String(user.role || "user").toLowerCase(),
    };

    // Cookie untuk klien web (React Native memakai token Bearer di bawah).
    const token = signAuthToken({ ...userData, token_version: user.token_version });
    const cookieStore = await cookies();
    cookieStore.set("user_session", token, sessionCookieOptions());

    // Simpan sesi untuk aplikasi mobile; diambil lewat
    // GET /api/auth/google/session?state=...
    const pending = await peekState(state);
    let redirect = pending?.redirect || null;
    if (pending?.webFlow && pending.webOrigin) {
      const returnTo =
        (pending.redirect || "/") === "/" && userData.role === "admin"
          ? "/dashboard"
          : pending.redirect || "/";
      await saveState(state, { user: userData, token, returnTo });
      redirect = `${pending.webOrigin}/api/auth/google-finish?state=${encodeURIComponent(state)}`;
    } else {
      await saveState(state, { user: userData, token });
    }

    return NextResponse.json(
      {
        role: userData.role,
        user: userData,
        token,
        redirect,
        message: "Login dengan Google berhasil!",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Google Auth Error:", error);
    return NextResponse.json(
      { message: "Gagal autentikasi dengan Google." },
      { status: 500 }
    );
  }
}
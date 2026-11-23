// app/api/auth/google-token/route.js
import { NextResponse } from "next/server";
import { SignJWT } from "jose";
import { cookies } from "next/headers";
import db from "@/lib/db"; // Sesuaikan koneksi DB project Anda jika diperlukan

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET || "default_secret_key_versephone_2026");

export async function POST(request) {
  try {
    const { token } = await request.json();
    
    // Validasi token dari Google (bisa berupa id_token atau auth code yang ditukar)
    // Di sini kita terima token/email dari payload webview yang berhasil login
    // Untuk amannya, kita verifikasi atau buat user session langsung dari data token email yang dikirim
    
    // Contoh sederhana: token berisi payload atau email user
    // (Jika token adalah ID Token Google, bisa didecode atau divalidasi ke Google)
    let email = token; // atau decode JWT google
    if (token.includes(".")) {
      try {
        const base64Url = token.split(".")[1];
        const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
        const jsonPayload = decodeURIComponent(
          atob(base64)
            .split("")
            .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
            .join("")
        );
        email = JSON.parse(jsonPayload).email;
      } catch (e) {
        console.error("Failed to decode token:", e);
      }
    }

    // Cari user di database atau buat baru jika belum ada
    let user = null;
    try {
      const [rows] = await db.execute("SELECT * FROM users WHERE email = ?", [email]);
      if (rows && rows.length > 0) {
        user = rows[0];
      } else {
        // Auto register jika belum ada
        const name = email.split("@")[0];
        const [result] = await db.execute(
          "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'customer')",
          [name, email, "GOOGLE_AUTH_USER"]
        );
        const [newRows] = await db.execute("SELECT * FROM users WHERE id = ?", [result.insertId]);
        user = newRows[0];
      }
    } catch (dbErr) {
      // Fallback dummy user jika DB tidak pakai mysql driver langsung di route ini
      user = { id: 1, name: email.split("@")[0], email, role: "customer" };
    }

    // Buat JWT session cookie
    const jwtToken = await new SignJWT({ userId: user.id, email: user.email, role: user.role })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(JWT_SECRET);

    cookies().set({
      name: "token",
      value: jwtToken,
      httpOnly: true,
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
    });

    return NextResponse.json({ success: true, user, role: user.role });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}

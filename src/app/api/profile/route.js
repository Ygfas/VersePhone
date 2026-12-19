import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import pool from "@/lib/db";
import { getSessionUser, signAuthToken } from "@/lib/admin-auth";
import { sessionCookieOptions } from "@/lib/auth-token";

export const dynamic = "force-dynamic";

function publicUser(row) {
  return {
    id_user: row.id_user,
    username: row.username,
    email: row.email,
    no_hp: row.no_hp || "",
    foto_profile: row.foto_profile || null,
    role: String(row.role || "user").toLowerCase(),
  };
}

export async function GET(req) {
  const session = await getSessionUser(req);
  if (!session) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    const [rows] = await pool.query(
      "SELECT id_user, username, email, no_hp, foto_profile, role, token_version FROM `user` WHERE id_user = ? LIMIT 1",
      [session.id_user]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ user: publicUser(rows[0]) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function PUT(req) {
  const session = await getSessionUser(req);
  if (!session) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const username = String(body.username || "").trim();
    const noHp = String(body.no_hp || "").replace(/[\s-]/g, "");

    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
      return NextResponse.json(
        { error: "Username 3-30 karakter, hanya huruf, angka, titik, garis bawah, atau strip." },
        { status: 400 }
      );
    }
    if (!/^[0-9]{9,13}$/.test(noHp)) {
      return NextResponse.json(
        { error: "Nomor telepon harus 9-13 digit angka." },
        { status: 400 }
      );
    }

    const [dupes] = await pool.query(
      "SELECT id_user FROM `user` WHERE LOWER(username) = LOWER(?) AND id_user <> ? LIMIT 1",
      [username, session.id_user]
    );
    if (dupes.length > 0) {
      return NextResponse.json({ error: "Username sudah dipakai pengguna lain." }, { status: 409 });
    }

    await pool.query("UPDATE `user` SET username = ?, no_hp = ? WHERE id_user = ?", [
      username,
      noHp,
      session.id_user,
    ]);

    const [rows] = await pool.query(
      "SELECT id_user, username, email, no_hp, foto_profile, role, token_version FROM `user` WHERE id_user = ? LIMIT 1",
      [session.id_user]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }

    const user = publicUser(rows[0]);
    const token = signAuthToken({ ...user, token_version: rows[0].token_version });

    // Sinkronkan cookie sesi web dengan data profil terbaru
    const cookieStore = await cookies();
    cookieStore.set("user_session", token, sessionCookieOptions());

    return NextResponse.json({ user, token, message: "Profil berhasil diperbarui." });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

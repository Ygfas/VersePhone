import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser, signAuthToken } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;
const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Foto disimpan di DB (foto_profile_blob); kolom `user.foto_profile` berisi
// URL publik /api/media/profile/<id>?v=<ts> supaya aman di serverless/Vercel.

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

async function loadUser(id) {
  const [rows] = await pool.query(
    "SELECT id_user, username, email, no_hp, foto_profile, role, token_version FROM `user` WHERE id_user = ? LIMIT 1",
    [id]
  );
  if (!rows[0]) return null;
  return { ...publicUser(rows[0]), token_version: Number(rows[0].token_version || 0) };
}

async function removeFile() {
  // Sejak foto disimpan di DB, tidak ada file fisik yang perlu dihapus.
}

export async function POST(req) {
  const session = await getSessionUser(req);
  if (!session) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    const form = await req.formData();
    const file = form.get("foto");
    if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) {
      return NextResponse.json({ error: "Pilih foto terlebih dahulu." }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Ukuran foto maksimal 2 MB." }, { status: 413 });
    }
    const ext = MIME_EXT[file.type];
    if (!ext) {
      return NextResponse.json({ error: "Format foto harus JPG, PNG, atau WEBP." }, { status: 415 });
    }

    const [oldRows] = await pool.query("SELECT foto_profile FROM `user` WHERE id_user = ? LIMIT 1", [
      session.id_user,
    ]);
    if (oldRows.length === 0) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const relPath = `/api/media/profile/${session.id_user}?v=${Date.now()}`;
    await pool.query(
      "UPDATE `user` SET foto_profile = ?, foto_profile_blob = ?, foto_profile_mime = ? WHERE id_user = ?",
      [relPath, buffer, file.type, session.id_user]
    );
    await removeFile();

    const user = await loadUser(session.id_user);
    const token = signAuthToken(user);
    const { token_version: _tv, ...publicU } = user;
    return NextResponse.json({ user: publicU, token, message: "Foto profil diperbarui." });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function DELETE(req) {
  const session = await getSessionUser(req);
  if (!session) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    const [rows] = await pool.query("SELECT foto_profile FROM `user` WHERE id_user = ? LIMIT 1", [
      session.id_user,
    ]);
    if (rows.length === 0) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }

    await pool.query(
      "UPDATE `user` SET foto_profile = NULL, foto_profile_blob = NULL, foto_profile_mime = NULL WHERE id_user = ?",
      [session.id_user]
    );
    await removeFile();

    const user = await loadUser(session.id_user);
    const token = signAuthToken(user);
    const { token_version: _tv, ...publicU } = user;
    return NextResponse.json({ user: publicU, token, message: "Foto profil dihapus." });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import pool from "@/lib/db";
import { getSessionUser, signAuthToken } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;
const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Kolom `user.foto_profile` menyimpan path relatif (/uploads/profile/...),
// file fisiknya di public/uploads/profile supaya bisa disajikan Next langsung.
const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads", "profile");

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

async function removeFile(relPath) {
  if (!relPath || !String(relPath).startsWith("/uploads/profile/")) return;
  try {
    await fs.unlink(path.join(process.cwd(), "public", String(relPath).replace(/^\//, "")));
  } catch {
    // File lama mungkin sudah tidak ada — tidak perlu menggagalkan request.
  }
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

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const name = `u${session.id_user}-${Date.now()}.${ext}`;
    await fs.writeFile(path.join(UPLOAD_DIR, name), Buffer.from(await file.arrayBuffer()));

    const relPath = `/uploads/profile/${name}`;
    await pool.query("UPDATE `user` SET foto_profile = ? WHERE id_user = ?", [relPath, session.id_user]);
    await removeFile(oldRows[0].foto_profile);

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

    await pool.query("UPDATE `user` SET foto_profile = NULL WHERE id_user = ?", [session.id_user]);
    await removeFile(rows[0].foto_profile);

    const user = await loadUser(session.id_user);
    const token = signAuthToken(user);
    const { token_version: _tv, ...publicU } = user;
    return NextResponse.json({ user: publicU, token, message: "Foto profil dihapus." });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

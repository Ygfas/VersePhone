import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables, logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

// Notifikasi biasa = pengumuman yang dikirim admin lewat /api/push/send.
// Daftar ini yang tampil di layar Notifikasi aplikasi pengguna.
export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await ensureAdminTables().catch((e) =>
      console.warn("[dashboard/pengumuman] init tabel dilewati:", e.message)
    );
    const [rows] = await pool.query(
      `SELECT id_pengumuman, title, body, route, created_at
         FROM pengumuman ORDER BY id_pengumuman DESC LIMIT 200`
    );
    return NextResponse.json({ items: rows });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function DELETE(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID notifikasi tidak valid." }, { status: 400 });
  }

  try {
    const [found] = await pool.query(
      "SELECT id_pengumuman, title FROM pengumuman WHERE id_pengumuman = ?",
      [id]
    );
    if (found.length === 0) {
      return NextResponse.json({ error: "Notifikasi tidak ditemukan." }, { status: 404 });
    }

    await pool.query("DELETE FROM pengumuman WHERE id_pengumuman = ?", [id]);
    await logAdminAudit(pool, {
      actor: auth.user,
      action: "DELETE_NOTIFICATION",
      entity: "pengumuman",
      entityId: id,
      detail: found[0].title,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

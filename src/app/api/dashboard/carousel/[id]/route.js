import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

export async function PUT(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [existing] = await pool.query("SELECT id FROM carousel WHERE id = ? LIMIT 1", [id]);
    if (existing.length === 0) {
      return NextResponse.json({ error: "Slide tidak ditemukan." }, { status: 404 });
    }

    const fd = await req.formData();
    const file = fd.get("gambar");
    if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) {
      return NextResponse.json({ error: "Gambar pengganti wajib dipilih." }, { status: 400 });
    }
    if (file.size > 4 * 1024 * 1024) {
      return NextResponse.json({ error: "Ukuran gambar maksimal 4 MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    await pool.query("UPDATE carousel SET gambar = ? WHERE id = ?", [buffer, id]);

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "UPDATE_CAROUSEL",
      entity: "carousel",
      entityId: id,
      detail: `Ganti gambar (${Math.round(file.size / 1024)} KB)`,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [result] = await pool.query("DELETE FROM carousel WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return NextResponse.json({ error: "Slide tidak ditemukan." }, { status: 404 });
    }

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "DELETE_CAROUSEL",
      entity: "carousel",
      entityId: id,
      detail: "Hapus slide carousel",
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

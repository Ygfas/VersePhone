import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [rows] = await pool.query(
      `SELECT id_artikel, judul, konten, sumber,
              CASE WHEN gambar_artikel IS NOT NULL AND LENGTH(gambar_artikel) > 0 THEN 1 ELSE 0 END as has_image
       FROM artikel WHERE id_artikel = ? LIMIT 1`,
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Artikel tidak ditemukan." }, { status: 404 });
    }
    const r = rows[0];
    return NextResponse.json({
      ...r,
      imageUrl: r.has_image ? `/api/dashboard/artikel/image/${r.id_artikel}` : null,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const fd = await req.formData();
    const judul = String(fd.get("judul") || "").trim();
    const konten = String(fd.get("konten") || "").trim();
    const sumber = String(fd.get("sumber") || "").trim();
    const file = fd.get("gambar_artikel");

    if (judul.length < 3) {
      return NextResponse.json({ error: "Judul artikel minimal 3 karakter." }, { status: 400 });
    }
    if (konten.length < 20) {
      return NextResponse.json({ error: "Konten artikel minimal 20 karakter." }, { status: 400 });
    }

    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      if (file.size > 5 * 1024 * 1024) {
        return NextResponse.json({ error: "Ukuran gambar maksimal 5 MB." }, { status: 400 });
      }
      const buf = Buffer.from(await file.arrayBuffer());
      await pool.query(
        "UPDATE artikel SET judul=?, konten=?, sumber=?, gambar_artikel=? WHERE id_artikel=?",
        [judul, konten, sumber || "versephone.id", buf, id]
      );
    } else {
      await pool.query(
        "UPDATE artikel SET judul=?, konten=?, sumber=? WHERE id_artikel=?",
        [judul, konten, sumber || "versephone.id", id]
      );
    }

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "UPDATE_ARTICLE",
      entity: "artikel",
      entityId: id,
      detail: judul,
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
    const [existing] = await pool.query(
      "SELECT judul FROM artikel WHERE id_artikel = ? LIMIT 1",
      [id]
    );
    if (existing.length === 0) {
      return NextResponse.json({ error: "Artikel tidak ditemukan." }, { status: 404 });
    }
    await pool.query("DELETE FROM artikel WHERE id_artikel = ?", [id]);

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "DELETE_ARTICLE",
      entity: "artikel",
      entityId: id,
      detail: existing[0].judul,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

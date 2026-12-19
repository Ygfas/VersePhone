import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

const TITLE_MAX = 30;

export async function PUT(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [existing] = await pool.query(
      "SELECT id_iklan FROM iklan_random WHERE id_iklan = ? LIMIT 1",
      [id]
    );
    if (existing.length === 0) {
      return NextResponse.json({ error: "Iklan tidak ditemukan." }, { status: 404 });
    }

    const fd = await req.formData();
    const title = String(fd.get("title") || "").trim();
    const text = String(fd.get("text") || "").trim();
    const file = fd.get("gambar");

    if (title.length < 3) {
      return NextResponse.json({ error: "Judul iklan minimal 3 karakter." }, { status: 400 });
    }
    if (title.length > TITLE_MAX) {
      return NextResponse.json(
        { error: `Judul iklan maksimal ${TITLE_MAX} karakter.` },
        { status: 400 }
      );
    }

    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      if (file.size > 4 * 1024 * 1024) {
        return NextResponse.json({ error: "Ukuran gambar maksimal 4 MB." }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      await pool.query("UPDATE iklan_random SET title = ?, text = ?, gambar = ? WHERE id_iklan = ?", [
        title,
        text,
        buffer,
        id,
      ]);
    } else {
      await pool.query("UPDATE iklan_random SET title = ?, text = ? WHERE id_iklan = ?", [
        title,
        text,
        id,
      ]);
    }

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "UPDATE_IKLAN",
      entity: "iklan_random",
      entityId: id,
      detail: title,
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
      "SELECT title FROM iklan_random WHERE id_iklan = ? LIMIT 1",
      [id]
    );
    if (existing.length === 0) {
      return NextResponse.json({ error: "Iklan tidak ditemukan." }, { status: 404 });
    }

    await pool.query("DELETE FROM iklan_random WHERE id_iklan = ?", [id]);

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "DELETE_IKLAN",
      entity: "iklan_random",
      entityId: id,
      detail: existing[0].title,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

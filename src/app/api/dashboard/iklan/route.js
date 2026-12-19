import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

// CRUD iklan_random (iklan acak di beranda web + app).
// Kolom: id_iklan, gambar MEDIUMBLOB, title VARCHAR(30), text LONGTEXT.
const TITLE_MAX = 30;

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const [rows] = await pool.query(
      `SELECT id_iklan, title, text,
              CASE WHEN gambar IS NOT NULL AND LENGTH(gambar) > 0 THEN 1 ELSE 0 END AS has_image
       FROM iklan_random
       ORDER BY id_iklan ASC`
    );

    return NextResponse.json(
      rows.map(({ has_image, ...row }) => ({
        ...row,
        imageUrl: has_image ? `/api/iklan/image/${row.id_iklan}` : null,
      }))
    );
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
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
    if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) {
      return NextResponse.json({ error: "Gambar iklan wajib dipilih." }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "Ukuran gambar maksimal 5 MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const [result] = await pool.query(
      "INSERT INTO iklan_random (gambar, title, text) VALUES (?, ?, ?)",
      [buffer, title, text]
    );

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "CREATE_IKLAN",
      entity: "iklan_random",
      entityId: result.insertId,
      detail: title,
    });

    return NextResponse.json({ success: true, id_iklan: result.insertId }, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

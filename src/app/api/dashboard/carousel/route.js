import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

// CRUD slide carousel. Gambar BLOB tidak pernah dikirim sebagai base64 —
// preview memakai /api/carousel/image/<id> yang sudah ada.
export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const [rows] = await pool.query(
      `SELECT id,
              CASE WHEN gambar IS NOT NULL AND LENGTH(gambar) > 0 THEN 1 ELSE 0 END AS has_image
       FROM carousel
       ORDER BY id ASC`
    );

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        imageUrl: r.has_image ? `/api/carousel/image/${r.id}` : null,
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
    const file = fd.get("gambar");

    if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) {
      return NextResponse.json({ error: "Gambar slide wajib dipilih." }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "Ukuran gambar maksimal 5 MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const [result] = await pool.query("INSERT INTO carousel (gambar) VALUES (?)", [buffer]);

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "CREATE_CAROUSEL",
      entity: "carousel",
      entityId: result.insertId,
      detail: `Slide baru (${Math.round(file.size / 1024)} KB)`,
    });

    return NextResponse.json({ success: true, id: result.insertId }, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

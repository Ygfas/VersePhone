import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import { escapeLike } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

const SORT_MAP = {
  newest: "id_artikel DESC",
  oldest: "id_artikel ASC",
  title_asc: "judul ASC, id_artikel ASC",
  title_desc: "judul DESC, id_artikel DESC",
};

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const sortKey = searchParams.get("sort") || "newest";
  const paginated = searchParams.get("paginated") === "1";
  const compact = searchParams.get("compact") === "1";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));
  const offset = (page - 1) * limit;

  try {
    const conditions = [];
    const params = [];

    if (q) {
      const like = `%${escapeLike(q)}%`;
      conditions.push("(judul LIKE ? ESCAPE '\\\\' OR konten LIKE ? ESCAPE '\\\\' OR sumber LIKE ? ESCAPE '\\\\')");
      params.push(like, like, like);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderBy = SORT_MAP[sortKey] || SORT_MAP.newest;

    const imageSelect = compact
      ? "NULL as gambar_base64, CASE WHEN gambar_artikel IS NOT NULL AND LENGTH(gambar_artikel) > 0 THEN 1 ELSE 0 END as has_image"
      : "TO_BASE64(gambar_artikel) as gambar_base64";

    let sql = `
      SELECT id_artikel, judul, konten, sumber, ${imageSelect}
      FROM artikel
      ${whereClause}
      ORDER BY ${orderBy}
    `;

    if (paginated) {
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM artikel ${whereClause}`,
        params
      );
      const total = Number(countRows[0]?.total || 0);
      sql += " LIMIT ? OFFSET ?";
      const [rows] = await pool.query(sql, [...params, limit, offset]);

      const items = rows.map((r) => ({
        id_artikel: r.id_artikel,
        judul: r.judul,
        konten: r.konten,
        sumber: r.sumber,
        imageUrl: r.has_image || r.gambar_base64 ? `/api/dashboard/artikel/image/${r.id_artikel}` : null,
      }));

      return NextResponse.json({
        items,
        total,
        page,
        limit,
        hasMore: offset + items.length < total,
      });
    }

    const [rows] = await pool.query(sql, params);
    return NextResponse.json(
      rows.map((r) => ({
        ...r,
        gambar_artikel: r.gambar_base64
          ? `data:image/jpeg;base64,${r.gambar_base64}`
          : null,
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

    let buffer = Buffer.alloc(0);
    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      if (file.size > 4 * 1024 * 1024) {
        return NextResponse.json({ error: "Ukuran gambar maksimal 4 MB." }, { status: 400 });
      }
      buffer = Buffer.from(await file.arrayBuffer());
    }

    const [result] = await pool.query(
      "INSERT INTO artikel (judul, konten, gambar_artikel, sumber) VALUES (?, ?, ?, ?)",
      [judul, konten, buffer, sumber || "versephone.id"]
    );

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "CREATE_ARTICLE",
      entity: "artikel",
      entityId: result.insertId,
      detail: judul,
    });

    return NextResponse.json({ success: true, id_artikel: result.insertId }, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

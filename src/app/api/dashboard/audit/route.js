import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";
import { escapeLike } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await ensureAdminTables();
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    const entity = (searchParams.get("entity") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "25", 10) || 25));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];
    if (q) {
      const like = `%${escapeLike(q)}%`;
      conditions.push(
        "(actor_name LIKE ? ESCAPE '\\\\' OR action LIKE ? ESCAPE '\\\\' OR entity_id LIKE ? ESCAPE '\\\\' OR detail LIKE ? ESCAPE '\\\\')"
      );
      params.push(like, like, like, like);
    }
    if (entity && entity !== "all") {
      conditions.push("entity = ?");
      params.push(entity);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [[countRows], [rows]] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total FROM admin_audit_log ${whereClause}`, params),
      pool.query(
        `SELECT id, actor_id, actor_name, action, entity, entity_id, detail,
                DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
         FROM admin_audit_log
         ${whereClause}
         ORDER BY id DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
    ]);

    const total = Number(countRows[0]?.total || 0);
    return NextResponse.json({
      items: rows,
      total,
      page,
      limit,
      hasMore: offset + rows.length < total,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

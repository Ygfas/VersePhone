import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { escapeLike, PAID_STATUS_LIST } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const role = (searchParams.get("role") || "").trim();

  try {
    const conditions = [];
    const params = [];

    if (q) {
      const like = `%${escapeLike(q)}%`;
      conditions.push(
        "(u.username LIKE ? ESCAPE '\\\\' OR u.email LIKE ? ESCAPE '\\\\' OR u.no_hp LIKE ? ESCAPE '\\\\')"
      );
      params.push(like, like, like);
    }

    if (role === "admin" || role === "user") {
      conditions.push("u.role = ?");
      params.push(role);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const paidPlaceholders = PAID_STATUS_LIST.map(() => "?").join(",");

    const [rows] = await pool.query(
      `SELECT
         u.id_user, u.username, u.email, u.no_hp, u.alamat, u.role,
         COUNT(t.id_transaksi) AS order_count,
         COALESCE(SUM(CASE WHEN t.status IN (${paidPlaceholders}) THEN ROUND(COALESCE(dp.harga, 0) * 1000000) ELSE 0 END), 0) AS total_spent
       FROM \`user\` u
       LEFT JOIN transaksi t ON u.id_user = t.id_user
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       ${whereClause}
       GROUP BY u.id_user, u.username, u.email, u.no_hp, u.alamat, u.role
       ORDER BY u.id_user DESC`,
      [...PAID_STATUS_LIST, ...params]
    );

    return NextResponse.json({
      items: rows.map((r) => ({
        id_user: r.id_user,
        username: r.username,
        email: r.email,
        no_hp: r.no_hp,
        alamat: r.alamat || "-",
        role: String(r.role || "user").toLowerCase(),
        orderCount: Number(r.order_count || 0),
        totalSpent: Number(r.total_spent || 0),
      })),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

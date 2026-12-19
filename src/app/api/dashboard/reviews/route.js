import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables, logAdminAudit } from "@/lib/db-init";
import { escapeLike } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

const STATUSES = ["pending", "approved", "rejected"];

function serialize(r) {
  return {
    ...r,
    rating: Number(r.rating),
    fotoUrl: r.foto || null,
  };
}

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "semua";
  const q = (searchParams.get("q") || "").trim();

  try {
    await ensureAdminTables();
    const conditions = [];
    const params = [];
    if (STATUSES.includes(status)) {
      conditions.push("r.status = ?");
      params.push(status);
    }
    if (q) {
      const like = `%${escapeLike(q)}%`;
      conditions.push("(u.username LIKE ? ESCAPE '\\\\' OR p.nama LIKE ? ESCAPE '\\\\' OR r.komentar LIKE ? ESCAPE '\\\\')");
      params.push(like, like, like);
    }

    const [rows] = await pool.query(
      `SELECT r.id_review, r.id_produk, r.id_user, r.rating, r.komentar, r.foto, r.status,
              r.created_at, r.updated_at, u.username, p.nama AS produk
         FROM review_produk r
         LEFT JOIN user u ON u.id_user = r.id_user
         LEFT JOIN produk p ON p.id_produk = r.id_produk
        ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
        ORDER BY FIELD(r.status, 'pending', 'approved', 'rejected'), r.updated_at DESC, r.id_review DESC
        LIMIT 200`,
      params
    );

    const items = rows.map(serialize);
    return NextResponse.json({
      items,
      total: items.length,
      counts: {
        pending: items.filter((i) => i.status === "pending").length,
        approved: items.filter((i) => i.status === "approved").length,
        rejected: items.filter((i) => i.status === "rejected").length,
      },
    });
  } catch (error) {
    console.error("GET /api/dashboard/reviews:", error.message);
    return NextResponse.json({ error: "Gagal memuat ulasan." }, { status: 500 });
  }
}

export async function PATCH(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await ensureAdminTables();
    const body = await req.json();
    const id = Number(body.id_review);
    const status = String(body.status || "").toLowerCase();
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "ID ulasan tidak valid." }, { status: 400 });
    }
    if (!STATUSES.includes(status)) {
      return NextResponse.json({ error: "Status ulasan tidak valid." }, { status: 400 });
    }

    const [result] = await pool.query(
      "UPDATE review_produk SET status = ?, updated_at = NOW() WHERE id_review = ?",
      [status, id]
    );
    if (result.affectedRows === 0) {
      return NextResponse.json({ error: "Ulasan tidak ditemukan." }, { status: 404 });
    }

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "MODERATE_REVIEW",
      entity: "review_produk",
      entityId: id,
      detail: `Status ulasan -> ${status}`,
    });

    return NextResponse.json({ success: true, status });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Gagal memperbarui ulasan." }, { status: 500 });
  }
}

export async function DELETE(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const id = Number(searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID ulasan tidak valid." }, { status: 400 });
  }

  try {
    await ensureAdminTables();
    const [rows] = await pool.query("SELECT foto FROM review_produk WHERE id_review = ? LIMIT 1", [id]);
    if (rows.length === 0) {
      return NextResponse.json({ error: "Ulasan tidak ditemukan." }, { status: 404 });
    }
    const foto = rows[0].foto;
    await pool.query("DELETE FROM review_produk WHERE id_review = ?", [id]);
    if (foto && String(foto).startsWith("/uploads/reviews/")) {
      try {
        await fs.unlink(path.join(process.cwd(), "public", String(foto).replace(/^\//, "")));
      } catch {
        // File sudah tidak ada — abaikan.
      }
    }
    await logAdminAudit(pool, {
      actor: auth.user,
      action: "DELETE_REVIEW",
      entity: "review_produk",
      entityId: id,
      detail: "Ulasan dihapus admin",
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Gagal menghapus ulasan." }, { status: 500 });
  }
}

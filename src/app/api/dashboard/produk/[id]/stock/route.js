import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/dashboard/produk/[id]/stock
 * Body: { delta: number, reason: string }
 */
export async function PATCH(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  const connection = await pool.getConnection();
  try {
    const body = await req.json();
    const delta = parseInt(String(body.delta ?? "0"), 10);
    const reason = String(body.reason || "").trim();

    if (!Number.isInteger(delta) || delta === 0) {
      return NextResponse.json(
        { error: "Perubahan stok harus bilangan bulat selain 0." },
        { status: 400 }
      );
    }
    if (reason.length < 3) {
      return NextResponse.json(
        { error: "Alasan penyesuaian stok wajib diisi (minimal 3 karakter)." },
        { status: 400 }
      );
    }

    await connection.beginTransaction();

    const [rows] = await connection.query(
      "SELECT d.id_detail_produk, d.stok, p.nama, p.jenis FROM detail_produk d JOIN produk p ON d.id_produk = p.id_produk WHERE p.id_produk = ? FOR UPDATE",
      [id]
    );
    if (rows.length === 0) {
      await connection.rollback();
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const row = rows[0];
    const nextStock = Number(row.stok) + delta;
    if (nextStock < 0) {
      await connection.rollback();
      return NextResponse.json(
        { error: `Stok tidak mencukupi (stok saat ini ${row.stok}).` },
        { status: 400 }
      );
    }

    await connection.query(
      "UPDATE detail_produk SET stok = ? WHERE id_detail_produk = ?",
      [nextStock, row.id_detail_produk]
    );

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "ADJUST_STOCK",
      entity: "produk",
      entityId: id,
      detail: `${row.nama} ${row.jenis || ""}: ${row.stok} -> ${nextStock} (${delta > 0 ? "+" : ""}${delta}). Alasan: ${reason}`,
    });

    await connection.commit();
    return NextResponse.json({ success: true, stok: nextStock });
  } catch (e) {
    await connection.rollback();
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

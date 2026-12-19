import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import { validasiKategoriInput } from "@/lib/kategori";

export const dynamic = "force-dynamic";

export async function PUT(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const body = await req.json().catch(() => ({}));
    const { errors, data } = validasiKategoriInput(body);
    if (Object.keys(errors).length > 0) {
      return NextResponse.json({ error: errors.nama }, { status: 400 });
    }

    const [rows] = await pool.query(
      "SELECT id_kategori FROM kategori WHERE id_kategori = ?",
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
    }

    try {
      await pool.query(
        "UPDATE kategori SET nama = ?, slug = ?, deskripsi = ? WHERE id_kategori = ?",
        [data.nama, data.slug, data.deskripsi, id]
      );
    } catch (e) {
      if (e.code === "ER_DUP_ENTRY") {
        return NextResponse.json(
          { error: "Kategori dengan nama yang sama sudah ada." },
          { status: 409 }
        );
      }
      throw e;
    }

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "UPDATE_KATEGORI",
      entity: "kategori",
      entityId: Number(id),
      detail: data.nama,
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("PUT /api/dashboard/kategori/[id] Error:", e.message);
    return NextResponse.json({ error: "Gagal mengubah kategori." }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [rows] = await pool.query(
      `SELECT k.id_kategori, k.nama,
              (SELECT COUNT(*) FROM produk p WHERE p.id_kategori = k.id_kategori) AS jumlah_produk
       FROM kategori k WHERE k.id_kategori = ?`,
      [id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
    }
    if (Number(rows[0].jumlah_produk) > 0) {
      return NextResponse.json(
        {
          error: `Kategori masih dipakai ${rows[0].jumlah_produk} produk. Pindahkan produk ke kategori lain dulu.`,
        },
        { status: 409 }
      );
    }

    await pool.query("DELETE FROM kategori WHERE id_kategori = ?", [id]);
    await logAdminAudit(pool, {
      actor: auth.user,
      action: "DELETE_KATEGORI",
      entity: "kategori",
      entityId: Number(id),
      detail: rows[0].nama,
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("DELETE /api/dashboard/kategori/[id] Error:", e.message);
    return NextResponse.json({ error: "Gagal menghapus kategori." }, { status: 500 });
  }
}

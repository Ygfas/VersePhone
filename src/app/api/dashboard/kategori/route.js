import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import { validasiKategoriInput } from "@/lib/kategori";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const [rows] = await pool.query(
      `SELECT k.id_kategori, k.nama, k.slug, k.deskripsi,
              (SELECT COUNT(*) FROM produk p WHERE p.id_kategori = k.id_kategori) AS jumlah_produk
       FROM kategori k
       ORDER BY k.id_kategori ASC`
    );
    return NextResponse.json(rows);
  } catch (e) {
    console.error("GET /api/dashboard/kategori Error:", e.message);
    return NextResponse.json({ error: "Gagal memuat kategori." }, { status: 500 });
  }
}

export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const { errors, data } = validasiKategoriInput(body);
    if (Object.keys(errors).length > 0) {
      return NextResponse.json({ error: errors.nama }, { status: 400 });
    }

    const connection = await pool.getConnection();
    try {
      const [result] = await connection.query(
        "INSERT INTO kategori (nama, slug, deskripsi) VALUES (?, ?, ?)",
        [data.nama, data.slug, data.deskripsi]
      );
      await logAdminAudit(connection, {
        actor: auth.user,
        action: "CREATE_KATEGORI",
        entity: "kategori",
        entityId: result.insertId,
        detail: data.nama,
      });
      return NextResponse.json({ success: true, id_kategori: result.insertId }, { status: 201 });
    } catch (e) {
      if (e.code === "ER_DUP_ENTRY") {
        return NextResponse.json(
          { error: "Kategori dengan nama yang sama sudah ada." },
          { status: 409 }
        );
      }
      throw e;
    } finally {
      connection.release();
    }
  } catch (e) {
    console.error("POST /api/dashboard/kategori Error:", e.message);
    return NextResponse.json({ error: "Gagal menambah kategori." }, { status: 500 });
  }
}

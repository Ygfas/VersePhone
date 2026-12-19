import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    const [rows] = await pool.query(
      `SELECT k.id_kategori, k.nama, k.slug, k.deskripsi,
              (SELECT COUNT(*) FROM produk p WHERE p.id_kategori = k.id_kategori) AS jumlah_produk
       FROM kategori k
       ORDER BY k.id_kategori ASC`
    );
    return NextResponse.json(rows, {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Gagal mengambil data kategori" }, { status: 500 });
  }
}

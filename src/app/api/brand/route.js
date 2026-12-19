import { NextResponse } from "next/server";
import pool from "@/lib/db";

// Daftar brand diambil dari produk (biar selalu sinkron), logo dari tabel brand.
export async function GET() {
  try {
    const [rows] = await pool.query(`
      SELECT p.nama AS nama, b.id_brand AS id_brand, CRC32(b.logo) AS logo_hash
      FROM (SELECT DISTINCT nama FROM produk WHERE nama IS NOT NULL AND nama <> '') p
      LEFT JOIN brand b ON LOWER(b.nama) = LOWER(p.nama)
      ORDER BY p.nama
    `);
    const data = rows.map((r) => ({
      id: String(r.nama).toLowerCase(),
      nama: r.nama,
      // ?v=<hash> supaya cache gambar ikut berganti saat logo brand diedit admin.
      logo: r.id_brand ? `/api/brand/image/${r.id_brand}${r.logo_hash ? `?v=${r.logo_hash}` : ""}` : null,
    }));
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Gagal mengambil data brand" }, { status: 500 });
  }
}

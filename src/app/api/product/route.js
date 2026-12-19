import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { PRODUK_LIST_SQL, petakanGambarProduk } from "@/lib/products-query";

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const kategoriSlug = (searchParams.get("kategori") || "").trim().toLowerCase();

    const sql = kategoriSlug ? `${PRODUK_LIST_SQL} WHERE k.slug = ?` : PRODUK_LIST_SQL;
    const [rows] = await pool.query(sql, kategoriSlug ? [kategoriSlug] : []);
    let formattedRows = petakanGambarProduk(rows);

    // Pagination opsional lewat ?limit=&page=; tanpa parameter tetap kirim semua
    // (mobile memakai array penuh, jadi bentuk respons lama dipertahankan).
    const parsedLimit = parseInt(searchParams.get("limit") || "0", 10) || 0;
    const limit = parsedLimit > 0 ? Math.min(100, parsedLimit) : 0;
    if (limit > 0) {
      const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
      const total = formattedRows.length;
      formattedRows = formattedRows.slice((page - 1) * limit, page * limit);
      return NextResponse.json(formattedRows, {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
          "X-Total-Count": String(total),
        },
      });
    }

    return NextResponse.json(formattedRows, {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Gagal mengambil data produk" },
      { status: 500 }
    );
  }
}

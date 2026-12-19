// app/api/product/search/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { PRODUK_SEARCH_SQL } from "@/lib/products-query";

export async function GET() {
  try {
    // Kolom gambar (BLOB) sengaja tidak diambil: gambar dilayani /api/product/image/[id].
    const [rows] = await pool.query(PRODUK_SEARCH_SQL);
    return NextResponse.json(rows, {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Gagal mengambil data search" },
      { status: 500 }
    );
  }
}

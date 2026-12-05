// app/api/product/search/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    // Kolom gambar (BLOB) sengaja tidak diambil: gambar dilayani /api/product/image/[id].
    const [rows] = await pool.query(
      `SELECT p.id_produk, p.nama, p.jenis, d.* FROM produk p
       LEFT JOIN detail_produk d ON p.id_produk = d.id_produk`
    );

    return NextResponse.json(rows, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil data search", details: error.message },
      { status: 500 }
    );
  }
}

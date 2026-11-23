// app/api/product/search/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    // Ambil id, nama (untuk slug), dan jenis (untuk dropdown) dengan LEFT JOIN
    // Ambil semua kolom produk dan detail seperti route detail (terhindar tebak nama kolom) + gambar base64
    const [rows] = await pool.query(
      `SELECT p.*, d.*, TO_BASE64(p.gambar) as gambar FROM produk p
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

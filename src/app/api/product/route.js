import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    const [rows] = await pool.query(`
      SELECT p.*, d.* 
      FROM produk p
      LEFT JOIN detail_produk d ON p.id_produk = d.id_produk
    `);

    const formattedRows = rows.map((item) => ({
      ...item,
      gambar: item.id_produk ? `/api/product/image/${item.id_produk}` : null,
    }));

    return NextResponse.json(formattedRows, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil data produk", details: error.message },
      { status: 500 }
    );
  }
}

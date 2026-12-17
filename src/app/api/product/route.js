import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    const [rows] = await pool.query(`
      SELECT p.id_produk, p.nama, p.jenis, d.*,
        d.\`main camera\` AS main_camera,
        d.\`selfie camera\` AS selfie_camera,
        (SELECT COUNT(*) FROM review_produk rv WHERE rv.id_produk = p.id_produk) AS review_count,
        (SELECT ROUND(AVG(rv.rating), 1) FROM review_produk rv WHERE rv.id_produk = p.id_produk) AS rating_average
      FROM produk p
      LEFT JOIN detail_produk d ON d.id_detail_produk = (
        SELECT d2.id_detail_produk FROM detail_produk d2
         WHERE d2.id_produk = p.id_produk
         ORDER BY d2.harga ASC LIMIT 1
      )
    `);

    const formattedRows = rows.map((item) => ({
      ...item,
      gambar: item.id_produk ? `/api/product/image/${item.id_produk}` : null,
    }));

    return NextResponse.json(formattedRows, {
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil data produk", details: error.message },
      { status: 500 }
    );
  }
}

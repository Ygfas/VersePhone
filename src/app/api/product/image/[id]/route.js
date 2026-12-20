import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const [rows] = await pool.query(
      `SELECT gambar FROM produk WHERE id_produk = ?`,
      [id]
    );

    if (rows.length === 0 || !rows[0].gambar) {
      return new NextResponse("Not Found", { status: 404 });
    }

    const imageBuffer = Buffer.from(rows[0].gambar);

    return new NextResponse(imageBuffer, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    console.error(error);
    return new NextResponse("Terjadi kesalahan pada server.", { status: 500 });
  }
}

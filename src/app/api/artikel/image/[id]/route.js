import { NextResponse } from "next/server";
import pool from "@/lib/db";

// Stream BLOB gambar artikel (dipakai oleh /api/artikel dan layar admin).
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const [rows] = await pool.query(
      "SELECT gambar_artikel FROM artikel WHERE id_artikel = ?",
      [id]
    );

    if (rows.length === 0 || !rows[0].gambar_artikel) {
      return new NextResponse("Not Found", { status: 404 });
    }

    return new NextResponse(Buffer.from(rows[0].gambar_artikel), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    console.error(error);
    return new NextResponse("Terjadi kesalahan pada server.", { status: 500 });
  }
}

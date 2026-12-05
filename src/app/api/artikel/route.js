// app/api/artikel/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    // Jangan kirim BLOB gambar sebagai base64: payload >1 MB bikin HP timeout
    // ("Fetch request has been canceled"). Klien ambil /api/artikel/image/[id].
    const [rows] = await pool.query(
      `SELECT id_artikel, judul, konten, sumber,
        CASE WHEN gambar_artikel IS NOT NULL AND LENGTH(gambar_artikel) > 0
             THEN 1 ELSE 0 END AS has_image
       FROM artikel`
    );

    const formattedRows = rows.map(({ has_image, ...row }) => ({
      ...row,
      gambar_artikel: has_image ? `/api/artikel/image/${row.id_artikel}` : null,
    }));

    return NextResponse.json(formattedRows, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

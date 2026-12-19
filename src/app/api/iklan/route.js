// app/api/iklan/route.js
import { NextResponse } from "next/server";
import pool from "@/lib/db";

export const dynamic = "force-dynamic";

// Gambar iklan adalah BLOB (~150 KB). Kirim URL saja, bukan base64.
export async function GET() {
  try {
    const [rows] = await pool.query(
      `SELECT id_iklan, title, text,
        CASE WHEN gambar IS NOT NULL AND LENGTH(gambar) > 0 THEN 1 ELSE 0 END AS has_image
       FROM iklan_random`
    );

    const data = rows.map(({ has_image, ...row }) => ({
      ...row,
      gambar: has_image ? `/api/iklan/image/${row.id_iklan}` : null,
    }));

    return NextResponse.json(data);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

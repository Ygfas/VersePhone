import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { imageMimeFromBuffer } from "@/lib/payment-sync";

export async function GET(_req, { params }) {
  const { id } = await params;
  try {
    const [rows] = await pool.query(
      "SELECT gambar_artikel FROM artikel WHERE id_artikel = ? LIMIT 1",
      [id]
    );
    if (rows.length === 0 || !rows[0].gambar_artikel || rows[0].gambar_artikel.length === 0) {
      return new NextResponse(null, { status: 404 });
    }
    const buf = Buffer.from(rows[0].gambar_artikel);
    const mime = imageMimeFromBuffer(buf);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": mime === "application/octet-stream" ? "image/jpeg" : mime,
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch {
    return new NextResponse(null, { status: 500 });
  }
}

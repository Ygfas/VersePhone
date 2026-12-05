import { NextResponse } from "next/server";
import pool from "@/lib/db";

export const dynamic = "force-dynamic";

// Daftar slide carousel. Gambar disimpan sebagai BLOB, jadi hanya id yang
// dikirim dan gambarnya diambil dari /api/carousel/image/[id].
export async function GET() {
  try {
    const [rows] = await pool.query("SELECT id FROM carousel ORDER BY id ASC");
    return NextResponse.json(
      rows.map((r) => ({ id: r.id, image: `/api/carousel/image/${r.id}` })),
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil carousel", details: error.message },
      { status: 500 }
    );
  }
}

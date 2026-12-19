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
      { status: 200, headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil carousel" },
      { status: 500 }
    );
  }
}

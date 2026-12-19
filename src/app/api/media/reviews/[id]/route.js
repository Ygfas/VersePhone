import { NextResponse } from "next/server";
import pool from "@/lib/db";

// Foto ulasan disimpan di DB (LONGBLOB). URL di review_produk.foto: /api/media/reviews/<id_review>?v=<ts>
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return new NextResponse("Not found", { status: 404 });
  }
  try {
    const [rows] = await pool.query(
      "SELECT foto_blob, foto_mime FROM review_produk WHERE id_review = ? LIMIT 1",
      [id]
    );
    const blob = rows[0]?.foto_blob;
    if (!blob) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(Buffer.from(blob), {
      headers: {
        "Content-Type": rows[0].foto_mime || "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (e) {
    console.error("[media/reviews]", e.message);
    return new NextResponse("Server error", { status: 500 });
  }
}

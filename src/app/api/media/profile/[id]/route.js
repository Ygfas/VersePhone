import { NextResponse } from "next/server";
import pool from "@/lib/db";

// Foto profil disimpan di DB (LONGBLOB) supaya tidak bergantung filesystem
// serverless Vercel yang read-only. URL di user.foto_profile: /api/media/profile/<id>?v=<ts>
export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return new NextResponse("Not found", { status: 404 });
  }
  try {
    const [rows] = await pool.query(
      "SELECT foto_profile_blob, foto_profile_mime FROM `user` WHERE id_user = ? LIMIT 1",
      [id]
    );
    const blob = rows[0]?.foto_profile_blob;
    if (!blob) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(Buffer.from(blob), {
      headers: {
        "Content-Type": rows[0].foto_profile_mime || "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (e) {
    console.error("[media/profile]", e.message);
    return new NextResponse("Server error", { status: 500 });
  }
}

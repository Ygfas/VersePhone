import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const [rows] = await pool.query("SELECT logo FROM brand WHERE id_brand = ?", [id]);
    if (rows.length === 0 || !rows[0].logo) {
      return new NextResponse("Not Found", { status: 404 });
    }
    const buf = Buffer.from(rows[0].logo);
    // PNG signature 89 50 4E 47; selain itu anggap JPEG.
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": isPng ? "image/png" : "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error(error);
    return new NextResponse("Terjadi kesalahan pada server.", { status: 500 });
  }
}

import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const [rows] = await pool.query(`
      SELECT p.nama, d.stok 
      FROM produk p 
      JOIN detail_produk d ON p.id_produk = d.id_produk
      ORDER BY p.id_produk
    `);
    return NextResponse.json(rows);
  } catch {
    return NextResponse.json([], { status: 500 });
  }
}

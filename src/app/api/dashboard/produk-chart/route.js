import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET() {
  try {
    const [rows] = await pool.query(`
      SELECT p.nama, d.stok 
      FROM produk p 
      JOIN detail_produk d ON p.id_produk = d.id_produk
      ORDER BY p.id_produk
    `);
    return NextResponse.json(rows);
  } catch (e) {
    return NextResponse.json([], { status: 500 });
  }
}

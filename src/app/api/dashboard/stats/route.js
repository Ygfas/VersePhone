import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const [[t], [p], [u], [a]] = await Promise.all([
      pool.query("SELECT COUNT(*) as c FROM transaksi"),
      pool.query("SELECT COUNT(*) as c FROM produk"),
      pool.query("SELECT COUNT(*) as c FROM `user`"),
      pool.query("SELECT COUNT(*) as c FROM artikel"),
    ]);
    return NextResponse.json({
      totalTransaksi: t[0].c,
      totalProduk: p[0].c,
      totalUser: u[0].c,
      totalArtikel: a[0].c,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { withErrors } from "@/lib/api-error";

export const dynamic = "force-dynamic";

async function auth(req) {
  const user = await getSessionUser(req);
  if (!user) return { error: NextResponse.json({ error: "Silakan login." }, { status: 401 }) };
  return { user };
}

export const GET = withErrors(async (req) => {
  const { user, error } = await auth(req);
  if (error) return error;

  // Harga & gambar diambil dari varian termurah tiap produk.
  const [rows] = await pool.query(
    `SELECT w.id_produk, p.nama AS brand, COALESCE(p.jenis, p.nama) AS nama_produk,
            COALESCE((
              SELECT d.harga FROM detail_produk d
               WHERE d.id_produk = p.id_produk ORDER BY d.harga ASC LIMIT 1
            ), 0) AS harga
       FROM wishlist w
       JOIN produk p ON p.id_produk = w.id_produk
      WHERE w.id_user = ?
      ORDER BY w.created_at DESC`,
    [user.id_user]
  );

  return NextResponse.json(
    rows.map((r) => ({
      ...r,
      harga: Math.round(Number(r.harga) * 1000000),
      image: `/api/product/image/${r.id_produk}`,
    }))
  );
});

export const POST = withErrors(async (req) => {
  const { user, error } = await auth(req);
  if (error) return error;

  const { id_produk } = await req.json().catch(() => ({}));
  const idProduk = Number(id_produk);
  if (!idProduk) return NextResponse.json({ error: "id_produk wajib." }, { status: 400 });

  await pool.query("INSERT IGNORE INTO wishlist (id_user, id_produk) VALUES (?, ?)", [
    user.id_user,
    idProduk,
  ]);
  return NextResponse.json({ ok: true });
});

export const DELETE = withErrors(async (req) => {
  const { user, error } = await auth(req);
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const idProduk = Number(searchParams.get("id_produk"));
  if (!idProduk) return NextResponse.json({ error: "id_produk wajib." }, { status: 400 });

  await pool.query("DELETE FROM wishlist WHERE id_user = ? AND id_produk = ?", [
    user.id_user,
    idProduk,
  ]);
  return NextResponse.json({ ok: true });
});

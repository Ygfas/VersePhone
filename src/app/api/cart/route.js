import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { withErrors } from "@/lib/api-error";

export const dynamic = "force-dynamic";

// Harga di detail_produk tersimpan dalam juta rupiah (mis. 31.08 = Rp31.080.000),
// sama seperti yang dilakukan halaman /products.
const SELECT_CART = `
  SELECT c.id_cart, c.id_detail_produk, c.qty,
         dp.RAM, dp.ROM, dp.warna, dp.harga, dp.stok,
         p.id_produk, p.nama AS brand, COALESCE(p.jenis, p.nama) AS nama_produk
    FROM cart_item c
    JOIN detail_produk dp ON dp.id_detail_produk = c.id_detail_produk
    JOIN produk p ON p.id_produk = dp.id_produk
   WHERE c.id_user = ?
   ORDER BY c.id_cart ASC`;

function shape(rows) {
  return rows.map((r) => ({
    id_cart: r.id_cart,
    id_detail_produk: r.id_detail_produk,
    id_produk: r.id_produk,
    nama_produk: r.nama_produk,
    brand: r.brand,
    RAM: r.RAM,
    ROM: r.ROM,
    // Kolom warna di DB berisi teks bebas ("Warna\tBlack, White..."); rapikan untuk UI.
    warna: String(r.warna || "").replace(/^warna\s*/i, "").replace(/\s+/g, " ").trim(),
    stok: r.stok,
    qty: Number(r.qty),
    harga: Math.round(Number(r.harga) * 1000000),
    image: `/api/product/image/${r.id_produk}`,
  }));
}

async function auth(req) {
  const user = await getSessionUser(req);
  if (!user) {
    return { error: NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 }) };
  }
  return { user };
}

export const GET = withErrors(async (req) => {
  const { user, error } = await auth(req);
  if (error) return error;
  const [rows] = await pool.query(SELECT_CART, [user.id_user]);
  return NextResponse.json(shape(rows));
});

export const POST = withErrors(async (req) => {
  const { user, error } = await auth(req);
  if (error) return error;

  const { items } = await req.json();
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "items wajib diisi." }, { status: 400 });
  }

  for (const it of items) {
    const idDetail = Number(it.id_detail_produk);
    const qty = Math.min(99, Math.max(1, Number(it.qty) || 1));
    if (!idDetail) continue;

    const [[variant]] = await pool.query(
      "SELECT id_detail_produk FROM detail_produk WHERE id_detail_produk = ? LIMIT 1",
      [idDetail]
    );
    if (!variant) continue; // varian tidak ada -> lewati, jangan bikin baris yatim

    await pool.query(
      `INSERT INTO cart_item (id_user, id_detail_produk, qty) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE qty = GREATEST(qty, VALUES(qty))`,
      [user.id_user, idDetail, qty]
    );
  }

  const [rows] = await pool.query(SELECT_CART, [user.id_user]);
  return NextResponse.json(shape(rows));
});

export const PUT = withErrors(async (req) => {
  const { user, error } = await auth(req);
  if (error) return error;

  const { id_detail_produk, qty } = await req.json();
  const idDetail = Number(id_detail_produk);
  if (!idDetail) return NextResponse.json({ error: "id_detail_produk wajib." }, { status: 400 });

  if (Number(qty) <= 0) {
    await pool.query("DELETE FROM cart_item WHERE id_user = ? AND id_detail_produk = ?", [
      user.id_user,
      idDetail,
    ]);
    return NextResponse.json({ ok: true });
  }

  await pool.query("UPDATE cart_item SET qty = ? WHERE id_user = ? AND id_detail_produk = ?", [
    Math.min(99, Math.max(1, Number(qty) || 1)),
    user.id_user,
    idDetail,
  ]);
  return NextResponse.json({ ok: true });
});

export const DELETE = withErrors(async (req) => {
  const { user, error } = await auth(req);
  if (error) return error;

  const { searchParams } = new URL(req.url);
  if (searchParams.get("all") === "1") {
    await pool.query("DELETE FROM cart_item WHERE id_user = ?", [user.id_user]);
    return NextResponse.json({ ok: true });
  }

  const idDetail = Number(searchParams.get("id_detail_produk"));
  if (!idDetail) return NextResponse.json({ error: "id_detail_produk wajib." }, { status: 400 });

  await pool.query("DELETE FROM cart_item WHERE id_user = ? AND id_detail_produk = ?", [
    user.id_user,
    idDetail,
  ]);
  return NextResponse.json({ ok: true });
});

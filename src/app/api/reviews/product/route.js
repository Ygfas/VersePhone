import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

function clampRating(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return n;
}

async function summary(idProduk) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total, ROUND(AVG(rating), 1) AS rata_rata
     FROM review_produk WHERE id_produk = ?`,
    [idProduk]
  );
  const [dist] = await pool.query(
    `SELECT rating, COUNT(*) AS jumlah FROM review_produk
     WHERE id_produk = ? GROUP BY rating`,
    [idProduk]
  );
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  dist.forEach((d) => {
    distribution[d.rating] = Number(d.jumlah);
  });
  return {
    average: rows[0].total > 0 ? Number(rows[0].rata_rata) : 0,
    count: Number(rows[0].total),
    distribution,
  };
}

async function daftar(idProduk, idUser) {
  const [rows] = await pool.query(
    `SELECT r.id_review, r.rating, r.komentar, r.created_at, r.updated_at,
            r.id_user, u.username
     FROM review_produk r
     JOIN user u ON u.id_user = r.id_user
     WHERE r.id_produk = ?
     ORDER BY r.created_at DESC, r.id_review DESC
     LIMIT 100`,
    [idProduk]
  );
  const mine = idUser ? rows.find((r) => r.id_user === idUser) || null : null;
  return { reviews: rows, mine };
}

async function resolveProduct(id, slug) {
  if (id && Number(id) > 0) {
    const [rows] = await pool.query(
      "SELECT id_produk, nama FROM produk WHERE id_produk = ? LIMIT 1",
      [id]
    );
    return rows[0] || null;
  }
  if (slug) {
    const clean = String(slug).replace(/^product-/, "");
    if (Number(clean) > 0) {
      const [rows] = await pool.query(
        "SELECT id_produk, nama FROM produk WHERE id_produk = ? LIMIT 1",
        [clean]
      );
      if (rows[0]) return rows[0];
    }
  }
  return null;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  try {
    const product = await resolveProduct(searchParams.get("id"), searchParams.get("slug"));
    if (!product) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const session = await getSessionUser(request).catch(() => null);
    const ringkasan = await summary(product.id_produk);
    const { reviews, mine } = await daftar(product.id_produk, session?.id_user || null);

    return NextResponse.json(
      { id_produk: product.id_produk, nama: product.nama, summary: ringkasan, reviews, mine },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil ulasan.", details: error.message },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const rating = clampRating(body.rating);
    const komentar = String(body.komentar || "").trim().slice(0, 1000);
    const product = await resolveProduct(body.id_produk || body.id, body.slug);

    if (!product) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }
    if (!rating) {
      return NextResponse.json({ error: "Rating harus 1 sampai 5 bintang." }, { status: 400 });
    }

    await pool.query(
      `INSERT INTO review_produk (id_produk, id_user, rating, komentar)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE rating = VALUES(rating), komentar = VALUES(komentar)`,
      [product.id_produk, session.id_user, rating, komentar || null]
    );

    return NextResponse.json(
      { message: "Ulasan tersimpan.", summary: await summary(product.id_produk) },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal menyimpan ulasan.", details: error.message },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";

export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads", "reviews");

function clampRating(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return n;
}

async function summary(idProduk) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total, ROUND(AVG(rating), 1) AS rata_rata
     FROM review_produk WHERE id_produk = ? AND status = 'approved'`,
    [idProduk]
  );
  const [dist] = await pool.query(
    `SELECT rating, COUNT(*) AS jumlah FROM review_produk
     WHERE id_produk = ? AND status = 'approved' GROUP BY rating`,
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
  // Semua ulasan yang disetujui tampil; ulasan milik sendiri tetap terlihat
  // walau masih menunggu moderasi supaya penulis tahu statusnya.
  const [rows] = await pool.query(
    `SELECT r.id_review, r.rating, r.komentar, r.foto, r.status, r.created_at, r.updated_at,
            r.id_user, u.username
     FROM review_produk r
     JOIN user u ON u.id_user = r.id_user
     WHERE r.id_produk = ? AND (r.status = 'approved' OR r.id_user = ?)
     ORDER BY r.created_at DESC, r.id_review DESC
     LIMIT 100`,
    [idProduk, idUser || 0]
  );
  // Ulasan milik sendiri di-query terpisah supaya tetap ketemu walau di luar LIMIT 100.
  let mine = null;
  if (idUser) {
    const [mineRows] = await pool.query(
      `SELECT r.id_review, r.rating, r.komentar, r.foto, r.status, r.created_at, r.updated_at,
              r.id_user, u.username
       FROM review_produk r
       JOIN user u ON u.id_user = r.id_user
       WHERE r.id_produk = ? AND r.id_user = ?
       LIMIT 1`,
      [idProduk, idUser]
    );
    mine = mineRows[0] || null;
  }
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

async function removeFile(relPath) {
  if (!relPath || !String(relPath).startsWith("/uploads/reviews/")) return;
  try {
    await fs.unlink(path.join(process.cwd(), "public", String(relPath).replace(/^\//, "")));
  } catch {
    // File mungkin sudah hilang — tidak perlu menggagalkan request.
  }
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
    await ensureAdminTables();
    const contentType = request.headers.get("content-type") || "";
    const multipart = contentType.includes("multipart/form-data");
    const body = multipart ? await request.formData() : await request.json();
    const get = (key) => (multipart ? body.get(key) : body[key]);

    const rating = clampRating(get("rating"));
    const komentar = String(get("komentar") || "").trim().slice(0, 1000);
    const product = await resolveProduct(get("id_produk") || get("id"), get("slug"));
    const file = multipart ? body.get("foto") : null;

    if (!product) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }
    if (!rating) {
      return NextResponse.json({ error: "Rating harus 1 sampai 5 bintang." }, { status: 400 });
    }

    const [existingRows] = await pool.query(
      "SELECT foto, status FROM review_produk WHERE id_produk = ? AND id_user = ? LIMIT 1",
      [product.id_produk, session.id_user]
    );
    const existing = existingRows[0] || null;

    let foto = existing?.foto || null;
    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      if (file.size > MAX_BYTES) {
        return NextResponse.json({ error: "Ukuran foto maksimal 3 MB." }, { status: 413 });
      }
      const ext = MIME_EXT[file.type];
      if (!ext) {
        return NextResponse.json({ error: "Format foto harus JPG, PNG, atau WEBP." }, { status: 415 });
      }
      await fs.mkdir(UPLOAD_DIR, { recursive: true });
      const name = `r${product.id_produk}-u${session.id_user}-${Date.now()}.${ext}`;
      await fs.writeFile(path.join(UPLOAD_DIR, name), Buffer.from(await file.arrayBuffer()));
      const relPath = `/uploads/reviews/${name}`;
      await removeFile(existing?.foto);
      foto = relPath;
    }

    // Foto baru wajib ditinjau admin dulu; ulasan tanpa foto tetap langsung tampil.
    const status = file && file.size > 0 ? "pending" : existing?.status || "approved";

    await pool.query(
      `INSERT INTO review_produk (id_produk, id_user, rating, komentar, foto, status)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE rating = VALUES(rating), komentar = VALUES(komentar),
         foto = VALUES(foto), status = VALUES(status)`,
      [product.id_produk, session.id_user, rating, komentar || null, foto, status]
    );

    return NextResponse.json(
      {
        message:
          status === "pending"
            ? "Ulasan terkirim. Foto menunggu persetujuan admin."
            : "Ulasan tersimpan.",
        status,
        summary: await summary(product.id_produk),
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal menyimpan ulasan.", details: error.message },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  try {
    const product = await resolveProduct(searchParams.get("id"), searchParams.get("slug"));
    if (!product) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const [rows] = await pool.query(
      "SELECT id_review, foto FROM review_produk WHERE id_produk = ? AND id_user = ? LIMIT 1",
      [product.id_produk, session.id_user]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Ulasan tidak ditemukan." }, { status: 404 });
    }

    await pool.query("DELETE FROM review_produk WHERE id_review = ?", [rows[0].id_review]);
    await removeFile(rows[0].foto);

    return NextResponse.json(
      { message: "Ulasan kamu sudah dihapus.", summary: await summary(product.id_produk) },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal menghapus ulasan.", details: error.message },
      { status: 500 }
    );
  }
}

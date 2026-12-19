import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { ipOf, rateLimit } from "@/lib/rate-limit";
import {
  isImageBlob,
  jakartaNowSql,
  orderCreatedAtMs,
  PAID_STATUSES,
  readPaymentMeta,
  sqlToEpochMs,
} from "@/lib/payment-sync";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB

/**
 * GET /api/payment/proof?order_id=...
 * Ringkasan pesanan untuk halaman unggah bukti pembayaran.
 */
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const order_id = searchParams.get("order_id");

  if (!order_id) {
    return NextResponse.json({ error: "order_id wajib disertakan." }, { status: 400 });
  }

  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      `SELECT t.kode_transaksi, t.status, t.id_user,
              DATE_FORMAT(pem.waktu_pembayaran, '%Y-%m-%d %H:%i:%s') AS created_sql,
              pem.bukti_pembayaran, p.nama AS nama_produk,
              f.first_name, f.user_name, f.no_tlp_or_email
         FROM transaksi t
         LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
         LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
         LEFT JOIN produk p ON dp.id_produk = p.id_produk
         LEFT JOIN form_transaksi f ON t.id_form = f.id_form
        WHERE t.kode_transaksi = ?
        LIMIT 1`,
      [order_id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = rows[0];
    const meta = readPaymentMeta(trx.bukti_pembayaran);
    const createdMs = orderCreatedAtMs(order_id, trx.created_sql);

    return NextResponse.json({
      success: true,
      order_id: trx.kode_transaksi,
      status: trx.status,
      paid: PAID_STATUSES.has(trx.status),
      has_proof: isImageBlob(trx.bukti_pembayaran),
      nama_produk: trx.nama_produk,
      total: Number(meta.gross_amount) || null,
      dibuat: trx.created_sql,
      dibuat_ms: Number.isFinite(createdMs) ? createdMs : sqlToEpochMs(trx.created_sql),
      pembeli: trx.first_name || trx.user_name || null,
    });
  } catch (error) {
    console.error("[GET /api/payment/proof] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

/**
 * POST /api/payment/proof
 * Unggah gambar bukti pembayaran untuk pesanan yang sudah ada.
 * Gambar disimpan pada kolom pembayaran.bukti_pembayaran (LONGBLOB).
 */
export async function POST(req) {
  const rl = await rateLimit(`proof:${ipOf(req)}`, 10, 600);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Terlalu banyak unggahan. Coba lagi beberapa menit lagi." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 600) } }
    );
  }

  const contentType = req.headers.get("content-type") || "";

  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "Gunakan multipart/form-data untuk mengunggah bukti pembayaran." },
      { status: 400 }
    );
  }

  const form = await req.formData();
  const order_id = String(form.get("order_id") || "").trim();
  const id_user = form.get("id_user");
  const file = form.get("bukti_pembayaran");

  if (!order_id) {
    return NextResponse.json({ error: "order_id wajib disertakan." }, { status: 400 });
  }

  if (!file || typeof file.arrayBuffer !== "function") {
    return NextResponse.json(
      { error: "File bukti pembayaran wajib diunggah." },
      { status: 400 }
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  if (bytes.byteLength === 0) {
    return NextResponse.json({ error: "File bukti pembayaran kosong." }, { status: 400 });
  }

  if (bytes.byteLength > MAX_BYTES) {
    return NextResponse.json(
      { error: "Ukuran file maksimal 4 MB." },
      { status: 413 }
    );
  }

  if (!isImageBlob(bytes)) {
    return NextResponse.json(
      { error: "Format file harus JPG, PNG, atau WEBP." },
      { status: 400 }
    );
  }

  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      `SELECT t.id_transaksi, t.id_user, t.status, t.id_pembayaran
         FROM transaksi t
        WHERE t.kode_transaksi = ?
        LIMIT 1`,
      [order_id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = rows[0];

    // Pemilik pesanan (bila keduanya diketahui) harus cocok.
    if (id_user && trx.id_user && Number(id_user) !== Number(trx.id_user)) {
      return NextResponse.json(
        { error: "Pesanan ini bukan milik akun Anda." },
        { status: 403 }
      );
    }

    if (PAID_STATUSES.has(trx.status)) {
      return NextResponse.json(
        { error: `Pesanan sudah berstatus ${trx.status}.` },
        { status: 409 }
      );
    }

    if (!trx.id_pembayaran) {
      const [insert] = await connection.query(
        "INSERT INTO pembayaran (waktu_pembayaran, bukti_pembayaran) VALUES (?, ?)",
        [jakartaNowSql(), bytes]
      );
      await connection.query(
        "UPDATE transaksi SET id_pembayaran = ? WHERE id_transaksi = ?",
        [insert.insertId, trx.id_transaksi]
      );
    } else {
      await connection.query(
        "UPDATE pembayaran SET bukti_pembayaran = ? WHERE id_pembayaran = ?",
        [bytes, trx.id_pembayaran]
      );
    }

    console.info(`[POST /api/payment/proof] Bukti untuk ${order_id} diterima (${bytes.byteLength} B).`);

    return NextResponse.json({
      success: true,
      order_id,
      status: trx.status,
      waiting_review: true,
      message: "Bukti pembayaran terkirim. Admin akan memverifikasi pesanan Anda.",
    });
  } catch (error) {
    console.error("[POST /api/payment/proof] Error:", error.message);

    if (/Data too long/i.test(error.message)) {
      return NextResponse.json(
        {
          error:
            "Kolom bukti_pembayaran belum mendukung file sebesar ini. Jalankan scripts/fix-payment-column.sql lalu coba lagi.",
        },
        { status: 500 }
      );
    }

    console.error(error);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

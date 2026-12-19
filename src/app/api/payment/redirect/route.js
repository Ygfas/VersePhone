import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSnapClient } from "@/lib/midtrans";
import { readPaymentMeta, syncTransaction } from "@/lib/payment-sync";

export const dynamic = "force-dynamic";

/**
 * Halaman bayar-ulang dari Riwayat Pesanan.
 *
 * Urutannya: sinkronkan dengan Midtrans DULU, baru putuskan boleh bayar ulang
 * atau tidak. Ini mencegah transaksi yang sebenarnya sudah lunas ikut
 * dibatalkan hanya karena penghitung waktu 60 menit.
 */
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const order_id = searchParams.get("order_id");

  if (!order_id) {
    return NextResponse.json({ error: "order_id wajib disertakan." }, { status: 400 });
  }

  const connection = await pool.getConnection();
  try {
    const synced = await syncTransaction(connection, order_id);

    if (!synced.found) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = synced.trx;

    if (synced.paid) {
      return NextResponse.json({
        success: true,
        order_id,
        status: synced.status,
        paid: true,
        already_paid: true,
      });
    }

    if (!synced.within_window) {
      return NextResponse.json(
        {
          error: "Waktu pembayaran 60 menit telah habis.",
          status: synced.status,
        },
        { status: 410 }
      );
    }

    const meta = readPaymentMeta(trx.bukti_pembayaran);

    // Nominal: utamakan data Midtrans, lalu meta Snap, terakhir harga produk.
    let gross_amount = Number(meta.gross_amount) || 0;
    if (!gross_amount) {
      const basePrice = Math.round(Number(trx.harga || 0) * 1000000);
      gross_amount = basePrice > 0 ? basePrice : 0;
    }

    if (!gross_amount || gross_amount < 1) {
      return NextResponse.json(
        { error: "Nominal pembayaran tidak valid untuk bayar ulang." },
        { status: 400 }
      );
    }

    // Snap masih pending -> URL lama masih bisa dipakai (tidak membuat order baru).
    if (meta.redirect_url && synced.midtrans_status === "pending") {
      return NextResponse.json({
        success: true,
        order_id,
        redirectUrl: meta.redirect_url,
        status: "Pending",
        expires_in_minutes: 60,
        reused: true,
      });
    }

    const [formRows] = await connection.query(
      `SELECT f.first_name, f.user_name, f.no_tlp_or_email
         FROM transaksi t
         LEFT JOIN form_transaksi f ON t.id_form = f.id_form
        WHERE t.kode_transaksi = ?
        LIMIT 1`,
      [order_id]
    );
    const form = formRows[0] || {};

    const customerEmail =
      form.no_tlp_or_email && String(form.no_tlp_or_email).includes("@")
        ? String(form.no_tlp_or_email)
        : `${String(form.user_name || "customer")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")}@example.com`;

    const buildParams = (snapOrderId) => ({
      transaction_details: {
        order_id: snapOrderId,
        gross_amount,
      },
      callbacks: {
        finish: "testreactnative://checkout",
      },
      expiry: {
        unit: "minutes",
        duration: 60,
      },
      item_details: [
        {
          id: String(trx.id_detail_produk || "ITEM"),
          price: gross_amount,
          quantity: 1,
          name: String(trx.nama_produk || "Produk").substring(0, 50),
        },
      ],
      customer_details: {
        first_name: String(form.first_name || "Customer").substring(0, 50),
        email: customerEmail,
        phone: String(form.no_tlp_or_email || "08123456789").substring(0, 20),
      },
    });

    const snap = getSnapClient();
    let snapOrderId = order_id;
    let transaction;

    try {
      transaction = await snap.createTransaction(buildParams(snapOrderId));
    } catch (firstError) {
      // Order Midtrans sudah expire/duplikat -> buat order_id baru di Midtrans
      // lalu ikat ke baris transaksi yang sama.
      console.warn(
        "[GET /api/payment/redirect] Snap lama tidak bisa dipakai, membuat order baru:",
        firstError.message
      );
      snapOrderId = `${order_id}-R${Date.now().toString().slice(-6)}`;
      if (snapOrderId.length > 70) {
        snapOrderId = `TRX-R${Date.now()}`;
      }
      transaction = await snap.createTransaction(buildParams(snapOrderId));
      await connection.query(
        "UPDATE transaksi SET kode_transaksi = ? WHERE id_transaksi = ?",
        [snapOrderId, trx.id_transaksi]
      );
    }

    const redirectUrl = transaction.redirect_url;

    // Jangan menimpa bukti pembayaran manual (gambar) dengan meta JSON.
    if (!synced.has_proof && trx.id_pembayaran) {
      const snapMeta = Buffer.from(
        JSON.stringify({
          channel: "midtrans_snap",
          gross_amount,
          redirect_url: redirectUrl,
          created_at: trx.created_sql,
          payment_type: meta.payment_type || "all",
        }),
        "utf8"
      );
      await connection.query(
        "UPDATE pembayaran SET bukti_pembayaran = ? WHERE id_pembayaran = ?",
        [snapMeta, trx.id_pembayaran]
      );
    }

    return NextResponse.json({
      success: true,
      order_id: snapOrderId,
      snapToken: transaction.token,
      redirectUrl,
      status: "Pending",
      expires_in_minutes: 60,
    });
  } catch (error) {
    console.error("[GET /api/payment/redirect] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

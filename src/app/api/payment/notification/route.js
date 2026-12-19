import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getMidtransConfig } from "@/lib/midtrans";
import { syncTransaction } from "@/lib/payment-sync";
import crypto from "crypto";

export const dynamic = "force-dynamic";

/**
 * Webhook Midtrans.
 *
 * Endpoint ini hanya memverifikasi signature lalu menyerahkan perubahan status
 * ke `syncTransaction`, sehingga hasilnya selalu sama dengan pengecekan manual
 * dari aplikasi (tidak ada dua logika status yang bisa berbeda).
 *
 * Catatan: di lingkungan lokal (localhost) Midtrans tidak bisa memanggil
 * endpoint ini. Karena itu sinkronisasi TIDAK boleh bergantung pada webhook —
 * aplikasi memanggil GET /api/payment dan POST /api/payment/sync.
 */
export async function POST(req) {
  const connection = await pool.getConnection();

  try {
    const notification = await req.json();
    console.log("[Midtrans Webhook] Notification received:", notification);

    const { order_id, status_code, gross_amount, signature_key } = notification;

    if (!order_id || !status_code || !gross_amount || !signature_key) {
      return NextResponse.json({ error: "Invalid notification payload." }, { status: 400 });
    }

    // Signature Midtrans: SHA512(order_id + status_code + gross_amount + serverKey)
    const { serverKey } = getMidtransConfig();
    const expectedSignature = crypto
      .createHash("sha512")
      .update(order_id + status_code + gross_amount + serverKey)
      .digest("hex");

    if (signature_key !== expectedSignature) {
      console.warn("[Midtrans Webhook] Invalid signature rejected for order:", order_id);
      return NextResponse.json({ error: "Invalid signature." }, { status: 403 });
    }

    const result = await syncTransaction(connection, order_id);

    if (!result.found) {
      console.warn(`[Midtrans Webhook] Transaksi ${order_id} tidak ada di database.`);
      return NextResponse.json({ message: "Transaction not found.", order_id }, { status: 200 });
    }

    console.log(
      `[Midtrans Webhook] ${order_id}: ${result.status} (midtrans=${
        result.midtrans_status || notification.transaction_status
      }, changed=${result.changed})`
    );

    return NextResponse.json({
      status: "OK",
      order_id,
      new_status: result.status,
      changed: result.changed,
    });
  } catch (error) {
    console.error("[Midtrans Webhook] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

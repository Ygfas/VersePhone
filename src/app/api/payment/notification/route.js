import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getMidtransConfig } from "@/lib/midtrans";
import crypto from "crypto";

export async function POST(req) {
  const connection = await pool.getConnection();

  try {
    const notification = await req.json();
    console.log("[Midtrans Webhook] Notification received:", notification);

    const {
      order_id,
      status_code,
      gross_amount,
      signature_key,
      transaction_status,
      fraud_status,
    } = notification;

    if (!order_id || !status_code || !gross_amount || !signature_key) {
      return NextResponse.json({ error: "Invalid notification payload." }, { status: 400 });
    }

    // 1. Validasi signature Midtrans (SHA512: order_id + status_code + gross_amount + serverKey)
    const { serverKey } = getMidtransConfig();
    const expectedSignature = crypto
      .createHash("sha512")
      .update(order_id + status_code + gross_amount + serverKey)
      .digest("hex");

    if (signature_key !== expectedSignature) {
      console.warn("[Midtrans Webhook] Invalid signature rejected for order:", order_id);
      return NextResponse.json({ error: "Invalid signature." }, { status: 403 });
    }

    // 2. Tentukan status baru
    let newStatus = "Pending";
    if (transaction_status === "capture") {
      if (fraud_status === "challenge") {
        newStatus = "Pending";
      } else if (fraud_status === "accept") {
        newStatus = "Success";
      }
    } else if (transaction_status === "settlement") {
      newStatus = "Success";
    } else if (["cancel", "deny", "expire"].includes(transaction_status)) {
      newStatus = "Cancelled";
    } else if (transaction_status === "pending") {
      newStatus = "Pending";
    }

    // 3. Ambil data transaksi saat ini
    const [rows] = await connection.query(
      `SELECT t.id_transaksi, t.status, t.id_detail_produk, t.id_pembayaran 
       FROM transaksi t 
       WHERE t.kode_transaksi = ? 
       LIMIT 1`,
      [order_id]
    );

    if (rows.length === 0) {
      console.warn(`[Midtrans Webhook] Transaksi ${order_id} tidak ditemukan di database.`);
      return NextResponse.json({ message: "Transaction not found." }, { status: 404 });
    }

    const currentTrx = rows[0];

    // 4. Update status jika berubah
    if (currentTrx.status !== newStatus) {
      const nowFormatted = new Date().toISOString().slice(0, 19).replace("T", " ");

      await connection.query(
        "UPDATE transaksi SET status = ? WHERE kode_transaksi = ?",
        [newStatus, order_id]
      );

      await connection.query(
        "UPDATE pembayaran SET waktu_pembayaran = ? WHERE id_pembayaran = ?",
        [nowFormatted, currentTrx.id_pembayaran]
      );

      // Kembalikan stok jika transaksi dibatalkan atau kadaluarsa
      if (newStatus === "Cancelled" && currentTrx.id_detail_produk) {
        await connection.query(
          "UPDATE detail_produk SET stok = stok + 1 WHERE id_detail_produk = ?",
          [currentTrx.id_detail_produk]
        );
      }

      console.log(`[Midtrans Webhook] Transaksi ${order_id} berhasil diupdate: ${currentTrx.status} -> ${newStatus}`);
    }

    return NextResponse.json({ status: "OK", order_id, new_status: newStatus });
  } catch (error) {
    console.error("[Midtrans Webhook] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  } finally {
    connection.release();
  }
}

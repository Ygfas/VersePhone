import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { syncTransaction } from "@/lib/payment-sync";
import { getSessionUser } from "@/lib/admin-auth";
import { catatPesananManual, prosesPesananGateway } from "@/lib/payment-order";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const connection = await pool.getConnection();
  const contentType = req.headers.get("content-type") || "";

  try {
    await connection.beginTransaction();

    // ── Multipart: manual upload bukti transfer dari web ──
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const hasil = await catatPesananManual(
        connection,
        {
          id_produk: formData.get("id_produk"),
          id_detail_produk: formData.get("id_detail_produk"),
          first_name: formData.get("first_name"),
          user_name: formData.get("user_name"),
          alamat: formData.get("alamat"),
          no_tlp_or_email: formData.get("no_tlp_or_email"),
          id_user: formData.get("id_user"),
          id_alamat: formData.get("id_alamat"),
        },
        formData.get("bukti_pembayaran")
      );
      if (hasil.error) {
        await connection.rollback();
        return NextResponse.json({ error: hasil.error }, { status: hasil.status || 400 });
      }
      await connection.commit();
      return NextResponse.json({ success: true, kode_transaksi: hasil.kode_transaksi }, { status: 201 });
    }

    // ── JSON: Midtrans Payment Gateway Flow ──
    const body = await req.json();
    const hasil = await prosesPesananGateway(connection, body);
    if (hasil.error) {
      await connection.rollback();
      return NextResponse.json({ error: hasil.error }, { status: hasil.status || 400 });
    }
    await connection.commit();
    return NextResponse.json(hasil.data, { status: 201 });
  } catch (error) {
    await connection.rollback();
    console.error("[POST /api/payment] Error:", error.message);
    return NextResponse.json(
      { error: error?.expose ? error.message : "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}

// ── GET: Cek status transaksi (selalu rekonsiliasi dengan Midtrans) ──
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const order_id = searchParams.get("order_id") || searchParams.get("kode_transaksi");

  if (!order_id) {
    return NextResponse.json({ error: "Parameter order_id wajib disertakan." }, { status: 400 });
  }

  const connection = await pool.getConnection();
  try {
    // Midtrans adalah sumber kebenaran. Status lunas tidak pernah diturunkan,
    // dan transaksi yang terlanjur Cancelled dipulihkan bila Midtrans
    // menyatakan settlement/capture.
    const synced = await syncTransaction(connection, order_id);

    if (!synced.found) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = synced.trx;

    // Bila ada sesi (web), hanya pemilik pesanan yang boleh membaca detail.
    // Tanpa sesi (mobile memanggil status dengan kode pesanan saja) perilaku
    // lama dipertahankan: kode transaksi berperan sebagai rahasia.
    const session = await getSessionUser(req);
    if (session && session.role !== "admin" && Number(trx.id_user) !== Number(session.id_user)) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      order_id,
      status: synced.status,
      paid: synced.paid,
      changed: synced.changed,
      midtrans_status: synced.midtrans_status,
      has_proof: synced.has_proof,
      waiting_review: synced.waiting_review,
      within_window: synced.within_window,
      is_cod: synced.is_cod === true,
      metode: trx.metode ?? null,
      // id_user hanya relevan untuk pemilik (sesi); jangan bocorkan tanpa sesi.
      ...(session ? { id_user: trx.id_user ?? null } : {}),
      nama_produk: trx.nama_produk,
      harga: trx.harga,
      waktu_pembayaran: trx.created_sql,
      payment_window_minutes: 60,
    });
  } catch (error) {
    console.error("[GET /api/payment] Error:", error.message);
    return NextResponse.json(
      { error: error?.expose ? error.message : "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}

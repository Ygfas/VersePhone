import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { reconcileTransactions } from "@/lib/payment-sync";

export const dynamic = "force-dynamic";

/**
 * Rekonsiliasi massal untuk aplikasi mobile.
 *
 * Dipanggil saat Riwayat Pesanan dibuka / aplikasi kembali aktif, sehingga
 * transaksi yang sebelumnya "Cancelled" padahal sudah dibayar akan otomatis
 * dipulihkan menjadi "Process" tanpa perlu disentuh manual.
 */
async function reconcile({ id_user, order_ids, limit }) {
  const connection = await pool.getConnection();
  try {
    const results = await reconcileTransactions(connection, {
      id_user,
      order_ids,
      limit,
    });
    return NextResponse.json({
      success: true,
      checked: results.length,
      changed: results.filter((row) => row.changed).length,
      results,
    });
  } finally {
    connection.release();
  }
}

function parseOrderIds(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) {
    return value
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

export async function POST(req) {
  try {
    let body = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    return await reconcile({
      id_user: body.id_user,
      order_ids: parseOrderIds(body.order_ids),
      limit: body.limit,
    });
  } catch (error) {
    console.error("[POST /api/payment/sync] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    return await reconcile({
      id_user: searchParams.get("id_user"),
      order_ids: parseOrderIds(searchParams.get("order_ids")),
      limit: searchParams.get("limit"),
    });
  } catch (error) {
    console.error("[GET /api/payment/sync] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

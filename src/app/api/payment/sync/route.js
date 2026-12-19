import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { reconcileTransactions } from "@/lib/payment-sync";
import { getSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

/**
 * Rekonsiliasi massal untuk aplikasi mobile.
 *
 * Dipanggil saat Riwayat Pesanan dibuka / aplikasi kembali aktif, sehingga
 * transaksi yang sebelumnya "Cancelled" padahal sudah dibayar akan otomatis
 * dipulihkan menjadi "Process" tanpa perlu disentuh manual.
 */
async function reconcile({ id_user, order_ids, limit, authed }) {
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
      // Tanpa sesi, klien tidak boleh membaca isi pesanan orang lain.
      // Aplikasi mobile hanya memakai angka checked/changed (isinya dibaca
      // ulang lewat endpoint riwayat), jadi bentuk ini aman untuk keduanya.
      ...(authed ? { results } : {}),
    });
  } finally {
    connection.release();
  }
}

/**
 * Sesi jadi sumber identitas. Tanpa sesi (mobile memanggil sync tanpa token)
 * id_user dari body masih dihormati agar rekonsiliasi tetap jalan, tetapi
 * hasil detail disensor — lihat reconcile().
 */
async function scope(req, requested) {
  const session = await getSessionUser(req);
  const isAdmin = session?.role === "admin";
  return {
    id_user: session ? (isAdmin ? requested : session.id_user) : requested,
    authed: Boolean(session),
  };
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

    const { id_user, authed } = await scope(req, body.id_user);
    return await reconcile({
      id_user,
      order_ids: parseOrderIds(body.order_ids),
      limit: body.limit,
      authed,
    });
  } catch (error) {
    console.error("[POST /api/payment/sync] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const { id_user, authed } = await scope(req, searchParams.get("id_user"));
    return await reconcile({
      id_user,
      order_ids: parseOrderIds(searchParams.get("order_ids")),
      limit: searchParams.get("limit"),
      authed,
    });
  } catch (error) {
    console.error("[GET /api/payment/sync] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

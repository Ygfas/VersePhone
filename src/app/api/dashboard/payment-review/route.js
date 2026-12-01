import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import pool from "@/lib/db";
import {
  imageMimeFromBuffer,
  isImageBlob,
  jakartaNowSql,
  PAID_STATUSES,
} from "@/lib/payment-sync";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const cookieStore = await cookies();
  const raw = cookieStore.get("user_session")?.value;
  if (!raw) return null;
  try {
    const user = JSON.parse(raw);
    return user && String(user.role).toLowerCase() === "admin" ? user : null;
  } catch {
    return null;
  }
}

function unauthorized() {
  return NextResponse.json({ error: "Butuh login admin." }, { status: 401 });
}

/**
 * GET /api/dashboard/payment-review
 * Daftar bukti pembayaran manual yang menunggu review admin.
 */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return unauthorized();

  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      `SELECT t.id_transaksi, t.kode_transaksi, t.status, t.id_detail_produk,
              pem.bukti_pembayaran,
              DATE_FORMAT(pem.waktu_pembayaran, '%Y-%m-%d %H:%i:%s') AS waktu_sql,
              p.nama AS nama_produk, f.first_name, f.user_name, f.no_tlp_or_email
         FROM transaksi t
         LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
         LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
         LEFT JOIN produk p ON dp.id_produk = p.id_produk
         LEFT JOIN form_transaksi f ON t.id_form = f.id_form
        WHERE t.status IN ('Pending', 'Cancelled')
        ORDER BY t.id_transaksi DESC
        LIMIT 100`
    );

    const items = rows
      .filter((row) => isImageBlob(row.bukti_pembayaran) && !PAID_STATUSES.has(row.status))
      .map((row) => ({
        id_transaksi: row.id_transaksi,
        order_id: row.kode_transaksi,
        status: row.status,
        nama_produk: row.nama_produk,
        pembeli: row.first_name || row.user_name || "-",
        kontak: row.no_tlp_or_email || "-",
        waktu: row.waktu_sql,
        bukti: `data:${imageMimeFromBuffer(row.bukti_pembayaran)};base64,${Buffer.from(
          row.bukti_pembayaran
        ).toString("base64")}`,
      }));

    return NextResponse.json({ success: true, count: items.length, items });
  } catch (error) {
    console.error("[GET /api/dashboard/payment-review] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  } finally {
    connection.release();
  }
}

/**
 * PATCH /api/dashboard/payment-review
 * Body: { order_id, action: "approve" | "reject" }
 */
export async function PATCH(req) {
  const admin = await requireAdmin();
  if (!admin) return unauthorized();

  const connection = await pool.getConnection();
  try {
    const body = await req.json();
    const order_id = String(body.order_id || "").trim();
    const action = String(body.action || "").trim();

    if (!order_id || !["approve", "reject"].includes(action)) {
      return NextResponse.json(
        { error: "Butuh order_id dan action (approve|reject)." },
        { status: 400 }
      );
    }

    const [rows] = await connection.query(
      `SELECT t.id_transaksi, t.status, t.id_detail_produk, pem.bukti_pembayaran
         FROM transaksi t
         LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
        WHERE t.kode_transaksi = ?
        LIMIT 1`,
      [order_id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = rows[0];

    if (PAID_STATUSES.has(trx.status)) {
      return NextResponse.json(
        { error: `Pesanan sudah berstatus ${trx.status}.` },
        { status: 409 }
      );
    }

    if (!isImageBlob(trx.bukti_pembayaran)) {
      return NextResponse.json(
        { error: "Pesanan ini tidak memiliki bukti pembayaran untuk direview." },
        { status: 400 }
      );
    }

    const newStatus = action === "approve" ? "Process" : "Cancelled";

    const [update] = await connection.query(
      "UPDATE transaksi SET status = ? WHERE kode_transaksi = ? AND status = ?",
      [newStatus, order_id, trx.status]
    );

    if (update.affectedRows === 0) {
      return NextResponse.json(
        { error: "Status pesanan berubah saat diproses. Muat ulang halaman." },
        { status: 409 }
      );
    }

    if (trx.id_detail_produk) {
      if (newStatus === "Cancelled" && trx.status !== "Cancelled") {
        await connection.query(
          "UPDATE detail_produk SET stok = stok + 1 WHERE id_detail_produk = ?",
          [trx.id_detail_produk]
        );
      } else if (newStatus === "Process" && trx.status === "Cancelled") {
        await connection.query(
          "UPDATE detail_produk SET stok = GREATEST(0, stok - 1) WHERE id_detail_produk = ?",
          [trx.id_detail_produk]
        );
      }
    }

    console.log(
      `[payment-review] ${order_id}: ${trx.status} -> ${newStatus} oleh admin ${
        admin.username || admin.id_user
      } pada ${jakartaNowSql()}`
    );

    return NextResponse.json({ success: true, order_id, status: newStatus });
  } catch (error) {
    console.error("[PATCH /api/dashboard/payment-review] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  } finally {
    connection.release();
  }
}

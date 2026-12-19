import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import {
  imageMimeFromBuffer,
  isImageBlob,
  jakartaNowSql,
  PAID_STATUSES,
} from "@/lib/payment-sync";
import { toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      `SELECT t.id_transaksi, t.kode_transaksi, t.status, t.id_detail_produk,
              pem.bukti_pembayaran,
              DATE_FORMAT(pem.waktu_pembayaran, '%Y-%m-%d %H:%i:%s') AS waktu_sql,
              COALESCE(p.jenis, p.nama) AS nama_produk, dp.harga,
              f.first_name, f.user_name, f.no_tlp_or_email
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
        hargaIdr: toIdr(row.harga),
        pembeli: [row.first_name, row.user_name].filter(Boolean).join(" ").trim() || "-",
        kontak: row.no_tlp_or_email || "-",
        waktu: row.waktu_sql,
        bukti: `data:${imageMimeFromBuffer(row.bukti_pembayaran)};base64,${Buffer.from(
          row.bukti_pembayaran
        ).toString("base64")}`,
      }));

    return NextResponse.json({ success: true, count: items.length, items });
  } catch (error) {
    console.error("[GET /api/dashboard/payment-review] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

export async function PATCH(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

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

    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT t.id_transaksi, t.status, t.id_detail_produk, pem.bukti_pembayaran
         FROM transaksi t
         LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
        WHERE t.kode_transaksi = ?
        LIMIT 1
        FOR UPDATE`,
      [order_id]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = rows[0];

    if (PAID_STATUSES.has(trx.status)) {
      await connection.rollback();
      return NextResponse.json(
        { error: `Pesanan sudah berstatus ${trx.status}.` },
        { status: 409 }
      );
    }

    if (!isImageBlob(trx.bukti_pembayaran)) {
      await connection.rollback();
      return NextResponse.json(
        { error: "Pesanan ini tidak memiliki bukti pembayaran untuk direview." },
        { status: 400 }
      );
    }

    const newStatus = action === "approve" ? "Process" : "Cancelled";

    await connection.query(
      "UPDATE transaksi SET status = ? WHERE id_transaksi = ?",
      [newStatus, trx.id_transaksi]
    );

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

    await logAdminAudit(connection, {
      actor: auth.user,
      action: action === "approve" ? "APPROVE_PAYMENT" : "REJECT_PAYMENT",
      entity: "transaksi",
      entityId: order_id,
      detail: `${trx.status} -> ${newStatus} pada ${jakartaNowSql()}`,
    });

    await connection.commit();
    return NextResponse.json({ success: true, order_id, status: newStatus });
  } catch (error) {
    await connection.rollback();
    console.error("[PATCH /api/dashboard/payment-review] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

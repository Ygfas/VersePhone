import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables, logAdminAudit } from "@/lib/db-init";
import { imageMimeFromBuffer, isImageBlob } from "@/lib/payment-sync";
import { toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

const ALLOWED_TRANSITIONS = {
  Pending: ["Process", "Success", "Cancelled"],
  Process: ["Shipped", "Delivered", "Success", "Cancelled"],
  Shipped: ["Delivered", "Success", "Cancelled"],
  Delivered: ["Success"],
  Success: ["Process", "Shipped", "Delivered"],
  Cancelled: ["Pending", "Process"],
};

export async function GET(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    await ensureAdminTables();
    const [rows] = await pool.query(
      `SELECT
         t.id_transaksi, t.id_user, t.kode_transaksi, t.status, t.id_detail_produk,
         t.metode, t.qty, t.voucher, t.diskon, t.resi,
         p.id_produk, p.nama AS brand_produk, COALESCE(p.jenis, p.nama) AS nama_produk,
         dp.RAM, dp.ROM, dp.SOC, dp.warna, dp.harga, dp.stok,
         f.first_name, f.user_name, f.alamat, f.no_tlp_or_email,
         pem.waktu_pembayaran, pem.bukti_pembayaran
       FROM transaksi t
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       LEFT JOIN produk p ON dp.id_produk = p.id_produk
       LEFT JOIN form_transaksi f ON t.id_form = f.id_form
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       WHERE t.id_transaksi = ? OR t.kode_transaksi = ?
       LIMIT 1`,
      [id, id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });
    }

    const r = rows[0];
    const hasProof = isImageBlob(r.bukti_pembayaran);
    const proofBase64 = hasProof
      ? `data:${imageMimeFromBuffer(r.bukti_pembayaran)};base64,${Buffer.from(
          r.bukti_pembayaran
        ).toString("base64")}`
      : null;

    const [auditRows] = await pool.query(
      `SELECT id, actor_name, action, detail, created_at
       FROM admin_audit_log
       WHERE entity = 'transaksi' AND (entity_id = ? OR entity_id = ?)
       ORDER BY id DESC LIMIT 20`,
      [String(r.id_transaksi), String(r.kode_transaksi)]
    );

    return NextResponse.json({
      id_transaksi: r.id_transaksi,
      kode_transaksi: r.kode_transaksi,
      status: r.status,
      resi: r.resi || null,
      voucher: r.voucher ? { kode: r.voucher, diskon: Number(r.diskon || 0) } : null,
      allowedTransitions: ALLOWED_TRANSITIONS[r.status] || [],
      produk: {
        id_produk: r.id_produk,
        brand: r.brand_produk,
        nama: r.nama_produk,
        RAM: r.RAM,
        ROM: r.ROM,
        SOC: r.SOC,
        warna: r.warna,
        stok: r.stok,
        harga: Number(r.harga || 0),
        hargaIdr: toIdr(r.harga),
        imageUrl: r.id_produk ? `/api/product/image/${r.id_produk}` : null,
      },
      pelanggan: {
        id_user: r.id_user,
        nama: [r.first_name, r.user_name].filter(Boolean).join(" ").trim() || "Pelanggan",
        alamat: r.alamat || "-",
        kontak: r.no_tlp_or_email || "-",
      },
      pembayaran: {
        metode: r.metode || null,
        qty: Number(r.qty) || 1,
        waktu_pembayaran: r.waktu_pembayaran || "-",
        hasProof,
        buktiDataUri: proofBase64,
      },
      history: auditRows,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function PATCH(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  const connection = await pool.getConnection();
  try {
    const body = await req.json();
    const nextStatus = String(body.status || "").trim();
    const reason = String(body.reason || "").trim();
    const hasResi = Object.prototype.hasOwnProperty.call(body, "resi");
    const resi = hasResi ? String(body.resi || "").trim().slice(0, 60) : null;

    if (nextStatus && !Object.keys(ALLOWED_TRANSITIONS).includes(nextStatus)) {
      return NextResponse.json({ error: "Status tidak valid." }, { status: 400 });
    }
    if (!nextStatus && !hasResi) {
      return NextResponse.json({ error: "Tidak ada perubahan." }, { status: 400 });
    }

    await connection.beginTransaction();

    const [rows] = await connection.query(
      "SELECT id_transaksi, kode_transaksi, status, id_detail_produk, qty FROM transaksi WHERE id_transaksi = ? OR kode_transaksi = ? FOR UPDATE",
      [id, id]
    );
    if (rows.length === 0) {
      await connection.rollback();
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = rows[0];

    // Nomor resi bisa diubah kapan saja tanpa mengubah status pesanan.
    if (hasResi) {
      await connection.query("UPDATE transaksi SET resi = ? WHERE id_transaksi = ?", [
        resi || null,
        trx.id_transaksi,
      ]);
      await logAdminAudit(connection, {
        actor: auth.user,
        action: "UPDATE_ORDER_RESI",
        entity: "transaksi",
        entityId: trx.kode_transaksi,
        detail: resi ? `Resi: ${resi}` : "Resi dikosongkan",
      });
    }

    if (!nextStatus) {
      await connection.commit();
      return NextResponse.json({ success: true, resi: resi || null });
    }

    if (trx.status === nextStatus) {
      await connection.commit();
      return NextResponse.json({
        success: true,
        status: nextStatus,
        resi: hasResi ? resi : undefined,
      });
    }

    const allowed = ALLOWED_TRANSITIONS[trx.status] || [];
    if (!allowed.includes(nextStatus)) {
      await connection.rollback();
      return NextResponse.json(
        { error: `Status tidak dapat diubah dari ${trx.status} ke ${nextStatus}.` },
        { status: 400 }
      );
    }

    if (nextStatus === "Cancelled" && reason.length < 3) {
      await connection.rollback();
      return NextResponse.json(
        { error: "Alasan pembatalan wajib diisi (minimal 3 karakter)." },
        { status: 400 }
      );
    }

    // Penyesuaian stok atomik saat keluar/masuk status Cancelled.
    // Pakai qty transaksi, bukan 1: checkout sekarang bisa multi-unit.
    const orderQty = Math.max(1, Number(trx.qty) || 1);
    if (trx.id_detail_produk) {
      if (nextStatus === "Cancelled" && trx.status !== "Cancelled") {
        await connection.query(
          "UPDATE detail_produk SET stok = stok + ? WHERE id_detail_produk = ?",
          [orderQty, trx.id_detail_produk]
        );
      } else if (nextStatus !== "Cancelled" && trx.status === "Cancelled") {
        const [stockRows] = await connection.query(
          "SELECT stok FROM detail_produk WHERE id_detail_produk = ? FOR UPDATE",
          [trx.id_detail_produk]
        );
        if (stockRows.length > 0 && Number(stockRows[0].stok) < orderQty) {
          await connection.rollback();
          return NextResponse.json(
            { error: "Stok produk sudah habis sehingga pesanan tidak bisa diaktifkan kembali." },
            { status: 409 }
          );
        }
        await connection.query(
          "UPDATE detail_produk SET stok = GREATEST(0, stok - ?) WHERE id_detail_produk = ?",
          [orderQty, trx.id_detail_produk]
        );
      }
    }

    await connection.query("UPDATE transaksi SET status = ? WHERE id_transaksi = ?", [
      nextStatus,
      trx.id_transaksi,
    ]);

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "UPDATE_ORDER_STATUS",
      entity: "transaksi",
      entityId: trx.kode_transaksi,
      detail: `${trx.status} -> ${nextStatus}${reason ? ` (${reason})` : ""}`,
    });

    await connection.commit();
    return NextResponse.json({ success: true, status: nextStatus });
  } catch (e) {
    await connection.rollback();
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

export async function DELETE(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      "SELECT id_transaksi, kode_transaksi, status, id_detail_produk, id_form, id_pembayaran FROM transaksi WHERE id_transaksi = ? FOR UPDATE",
      [id]
    );
    if (rows.length === 0) {
      await connection.rollback();
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }
    const trx = rows[0];
    if (trx.status !== "Pending" && trx.status !== "Cancelled") {
      await connection.rollback();
      return NextResponse.json(
        { error: "Transaksi yang sudah dibayar tidak boleh dihapus. Batalkan pesanan jika perlu." },
        { status: 409 }
      );
    }

    await connection.query("DELETE FROM transaksi WHERE id_transaksi = ?", [trx.id_transaksi]);
    if (trx.id_form) await connection.query("DELETE FROM form_transaksi WHERE id_form = ?", [trx.id_form]);
    if (trx.id_pembayaran) await connection.query("DELETE FROM pembayaran WHERE id_pembayaran = ?", [trx.id_pembayaran]);

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "DELETE_ORDER",
      entity: "transaksi",
      entityId: trx.kode_transaksi,
      detail: `Hapus transaksi status ${trx.status}`,
    });

    await connection.commit();
    return NextResponse.json({ success: true });
  } catch (e) {
    await connection.rollback();
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

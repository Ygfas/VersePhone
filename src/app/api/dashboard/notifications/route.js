import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";
import { isImageBlob, PAID_STATUSES } from "@/lib/payment-sync";
import { toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const structured = searchParams.get("structured") === "1";

  try {
    await ensureAdminTables().catch((e) =>
      console.warn("[dashboard/notifications] init tabel dilewati:", e.message)
    );

    const [[trxRows], [lowStockRows], [readRows]] = await Promise.all([
      pool.query(`
        SELECT t.id_transaksi, t.kode_transaksi, t.status, t.metode, t.total_bayar,
               COALESCE(pr.jenis, pr.nama, 'Produk') as nama,
               dp.harga,
               pem.waktu_pembayaran,
               pem.bukti_pembayaran
        FROM transaksi t
        LEFT JOIN (SELECT id_transaksi, MIN(id_item) AS id_item FROM order_item GROUP BY id_transaksi) omin
          ON omin.id_transaksi = t.id_transaksi
        LEFT JOIN order_item oi ON oi.id_item = omin.id_item
        LEFT JOIN detail_produk dp ON dp.id_detail_produk = COALESCE(oi.id_detail_produk, t.id_detail_produk)
        LEFT JOIN produk pr ON dp.id_produk = pr.id_produk
        LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
        ORDER BY t.id_transaksi DESC
        LIMIT 30
      `),
      pool.query(`
        SELECT p.id_produk, p.nama, COALESCE(p.jenis, p.nama) AS model, d.stok
        FROM detail_produk d
        JOIN produk p ON d.id_produk = p.id_produk
        WHERE d.stok < 10
        ORDER BY d.stok ASC
        LIMIT 15
      `),
      pool.query(
        "SELECT notif_key FROM admin_notification_reads WHERE id_user = ?",
        [auth.user.id_user]
      ),
    ]);

    if (!structured) {
      const formatted = trxRows.slice(0, 20).map((r) => ({
        id_transaksi: r.id_transaksi,
        kode_transaksi: r.kode_transaksi,
        status: r.status,
        nama: r.nama,
        waktu_pembayaran: r.waktu_pembayaran
          ? new Date(String(r.waktu_pembayaran).replace(" ", "T") + "+07:00").toLocaleString("id-ID")
          : "-",
      }));
      return NextResponse.json(formatted);
    }

    const readSet = new Set(readRows.map((r) => r.notif_key));
    const notifications = [];

    for (const r of trxRows) {
      const hasProof = isImageBlob(r.bukti_pembayaran);
      const isPaid = PAID_STATUSES.has(r.status);
      const waitingReview = hasProof && !isPaid;
      const key = waitingReview ? `review:${r.id_transaksi}` : `trx:${r.id_transaksi}:${r.status}`;

      notifications.push({
        key,
        type: waitingReview ? "payment_review" : isPaid ? "order_paid" : "order_created",
        title: waitingReview
          ? `Bukti pembayaran menunggu review`
          : r.metode === "cod" && r.status === "Pending"
          ? `COD menunggu konfirmasi: ${r.kode_transaksi}`
          : `Pesanan ${r.status}: ${r.kode_transaksi}`,
        body: `${r.nama} (${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(Number(r.total_bayar) > 0 ? Number(r.total_bayar) : toIdr(r.harga))})`,
        metode: r.metode || null,
        timestamp: r.waktu_pembayaran || null,
        isRead: readSet.has(key),
        target: waitingReview
          ? { route: "/(admin)/pembayaran" }
          : { route: `/(admin)/invoice/${r.id_transaksi}` },
      });
    }

    for (const p of lowStockRows) {
      const key = `low_stock:${p.id_produk}:${p.stok}`;
      notifications.push({
        key,
        type: "low_stock",
        title: p.stok <= 0 ? `Stok habis: ${p.model}` : `Stok menipis: ${p.model}`,
        body: `Tersisa ${p.stok} unit di inventaris (${p.nama}).`,
        timestamp: null,
        isRead: readSet.has(key),
        target: { route: `/(admin)/produk/${p.id_produk}` },
      });
    }

    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return NextResponse.json({
      unreadCount,
      items: notifications,
    });
  } catch (e) {
    console.error("GET /api/dashboard/notifications Error:", e.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

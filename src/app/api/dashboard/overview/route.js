import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";
import { isImageBlob } from "@/lib/payment-sync";
import {
  PAID_STATUS_LIST,
  resolvePeriodBounds,
  toIdr,
} from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

function calcDeltaPct(current, previous) {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await ensureAdminTables();
    const { searchParams } = new URL(req.url);
    const period = searchParams.get("period") || "30d";
    const fromParam = searchParams.get("from") || "";
    const toParam = searchParams.get("to") || "";

    const bounds = resolvePeriodBounds(period, fromParam, toParam);
    const paidPlaceholders = PAID_STATUS_LIST.map(() => "?").join(",");

    const dateFilter = bounds.startSql
      ? "WHERE pem.waktu_pembayaran >= ? AND pem.waktu_pembayaran <= ?"
      : "";
    const dateParams = bounds.startSql ? [bounds.startSql, bounds.endSql] : [];

    // 1. KPI periode saat ini
    const [kpiRows] = await pool.query(
      `SELECT
         COUNT(*) AS order_count,
         SUM(CASE WHEN t.status IN (${paidPlaceholders}) THEN 1 ELSE 0 END) AS paid_count,
         SUM(CASE WHEN t.status = 'Pending' THEN 1 ELSE 0 END) AS pending_count,
         SUM(CASE WHEN t.status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
         COALESCE(SUM(CASE WHEN t.status IN (${paidPlaceholders}) THEN ROUND(COALESCE(dp.harga, 0) * 1000000) ELSE 0 END), 0) AS revenue
       FROM transaksi t
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       ${dateFilter}`,
      [...PAID_STATUS_LIST, ...PAID_STATUS_LIST, ...dateParams]
    );

    const kpi = kpiRows[0] || {};
    const revenue = Number(kpi.revenue || 0);
    const orderCount = Number(kpi.order_count || 0);
    const paidCount = Number(kpi.paid_count || 0);
    const avgOrderValue = paidCount > 0 ? Math.round(revenue / paidCount) : 0;

    // 2. KPI periode pembanding (jika tidak all)
    let prevRevenue = null;
    let prevOrders = null;
    let prevAov = null;

    if (bounds.prevStartSql && bounds.prevEndSql) {
      const [prevRows] = await pool.query(
        `SELECT
           COUNT(*) AS order_count,
           SUM(CASE WHEN t.status IN (${paidPlaceholders}) THEN 1 ELSE 0 END) AS paid_count,
           COALESCE(SUM(CASE WHEN t.status IN (${paidPlaceholders}) THEN ROUND(COALESCE(dp.harga, 0) * 1000000) ELSE 0 END), 0) AS revenue
         FROM transaksi t
         LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
         LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
         WHERE pem.waktu_pembayaran >= ? AND pem.waktu_pembayaran <= ?`,
        [...PAID_STATUS_LIST, ...PAID_STATUS_LIST, bounds.prevStartSql, bounds.prevEndSql]
      );
      const p = prevRows[0] || {};
      prevRevenue = Number(p.revenue || 0);
      prevOrders = Number(p.order_count || 0);
      const pPaid = Number(p.paid_count || 0);
      prevAov = pPaid > 0 ? Math.round(prevRevenue / pPaid) : 0;
    }

    // 3. Seri penjualan harian
    const [seriesRows] = await pool.query(
      `SELECT
         LEFT(pem.waktu_pembayaran, 10) AS date_key,
         COUNT(*) AS orders,
         SUM(CASE WHEN t.status IN (${paidPlaceholders}) THEN 1 ELSE 0 END) AS paid_orders,
         COALESCE(SUM(CASE WHEN t.status IN (${paidPlaceholders}) THEN ROUND(COALESCE(dp.harga, 0) * 1000000) ELSE 0 END), 0) AS revenue
       FROM transaksi t
       JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       ${dateFilter}
       GROUP BY LEFT(pem.waktu_pembayaran, 10)
       ORDER BY date_key ASC`,
      [...PAID_STATUS_LIST, ...PAID_STATUS_LIST, ...dateParams]
    );

    const salesSeries = seriesRows
      .filter((r) => r.date_key)
      .map((r) => ({
        date: r.date_key,
        label: r.date_key.slice(5), // MM-DD
        orders: Number(r.orders || 0),
        paidOrders: Number(r.paid_orders || 0),
        revenue: Number(r.revenue || 0),
      }));

    // 4. Breakdown status
    const [statusRows] = await pool.query(
      `SELECT
         t.status,
         COUNT(*) AS count,
         COALESCE(SUM(ROUND(COALESCE(dp.harga, 0) * 1000000)), 0) AS amount
       FROM transaksi t
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       ${dateFilter}
       GROUP BY t.status`,
      dateParams
    );

    const statusBreakdown = statusRows.map((r) => ({
      status: r.status,
      count: Number(r.count || 0),
      amount: Number(r.amount || 0),
    }));

    // 5. Top 5 produk (berdasarkan pesanan dibayar pada periode)
    const topWhere = bounds.startSql
      ? `WHERE t.status IN (${paidPlaceholders}) AND pem.waktu_pembayaran >= ? AND pem.waktu_pembayaran <= ?`
      : `WHERE t.status IN (${paidPlaceholders})`;

    const [topRows] = await pool.query(
      `SELECT
         p.id_produk,
         p.nama,
         COALESCE(p.jenis, p.nama) AS model,
         COUNT(*) AS qty,
         COALESCE(SUM(ROUND(COALESCE(dp.harga, 0) * 1000000)), 0) AS revenue
       FROM transaksi t
       JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       JOIN produk p ON dp.id_produk = p.id_produk
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       ${topWhere}
       GROUP BY p.id_produk, p.nama, p.jenis
       ORDER BY revenue DESC, qty DESC
       LIMIT 5`,
      [...PAID_STATUS_LIST, ...dateParams]
    );

    // 6. Stok menipis (< 10)
    const [lowStockRows] = await pool.query(
      `SELECT p.id_produk, p.nama, COALESCE(p.jenis, p.nama) AS model, d.stok, d.harga
       FROM detail_produk d
       JOIN produk p ON d.id_produk = p.id_produk
       WHERE d.stok < 10
       ORDER BY d.stok ASC, p.id_produk ASC
       LIMIT 8`
    );

    // 7. 5 Pesanan terbaru (global atau sesuai periode)
    const [recentRows] = await pool.query(
      `SELECT
         t.id_transaksi,
         t.kode_transaksi,
         t.status,
         COALESCE(p.jenis, p.nama, 'Produk') AS nama_produk,
         dp.harga,
         COALESCE(NULLIF(CONCAT_WS(' ', f.first_name, f.user_name), ''), 'Pelanggan') AS pembeli,
         pem.waktu_pembayaran
       FROM transaksi t
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       LEFT JOIN produk p ON dp.id_produk = p.id_produk
       LEFT JOIN form_transaksi f ON t.id_form = f.id_form
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       ORDER BY t.id_transaksi DESC
       LIMIT 5`
    );

    // 8. Hitung bukti menunggu review + total entitas
    const [[reviewRows], [prodCount], [userCount], [artCount], [lowCount]] = await Promise.all([
      pool.query(
        `SELECT t.id_transaksi, pem.bukti_pembayaran
         FROM transaksi t
         LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
         WHERE t.status IN ('Pending', 'Cancelled')`
      ),
      pool.query("SELECT COUNT(*) AS c FROM produk"),
      pool.query("SELECT COUNT(*) AS c FROM `user`"),
      pool.query("SELECT COUNT(*) AS c FROM artikel"),
      pool.query("SELECT COUNT(*) AS c FROM detail_produk WHERE stok < 10"),
    ]);

    const pendingReviewCount = reviewRows.filter((r) => isImageBlob(r.bukti_pembayaran)).length;

    return NextResponse.json({
      period: bounds.period,
      range: { from: bounds.from, to: bounds.to },
      kpi: {
        revenue,
        orderCount,
        paidCount,
        pendingCount: Number(kpi.pending_count || 0),
        cancelledCount: Number(kpi.cancelled_count || 0),
        avgOrderValue,
        conversionRate: orderCount > 0 ? Math.round((paidCount / orderCount) * 1000) / 10 : 0,
        revenueDeltaPct: prevRevenue !== null ? calcDeltaPct(revenue, prevRevenue) : null,
        orderDeltaPct: prevOrders !== null ? calcDeltaPct(orderCount, prevOrders) : null,
        aovDeltaPct: prevAov !== null ? calcDeltaPct(avgOrderValue, prevAov) : null,
        pendingReviewCount,
        lowStockCount: Number(lowCount[0]?.c || 0),
        totalProduk: Number(prodCount[0]?.c || 0),
        totalUser: Number(userCount[0]?.c || 0),
        totalArtikel: Number(artCount[0]?.c || 0),
      },
      salesSeries,
      statusBreakdown,
      topProducts: topRows.map((r) => ({
        id_produk: r.id_produk,
        nama: r.nama,
        model: r.model,
        qty: Number(r.qty || 0),
        revenue: Number(r.revenue || 0),
      })),
      lowStockItems: lowStockRows.map((r) => ({
        id_produk: r.id_produk,
        nama: r.nama,
        model: r.model,
        stok: Number(r.stok || 0),
        hargaIdr: toIdr(r.harga),
      })),
      recentOrders: recentRows.map((r) => ({
        id_transaksi: r.id_transaksi,
        kode_transaksi: r.kode_transaksi,
        status: r.status,
        nama_produk: r.nama_produk,
        pembeli: r.pembeli,
        hargaIdr: toIdr(r.harga),
        waktu_pembayaran: r.waktu_pembayaran || null,
      })),
    });
  } catch (err) {
    console.error("[GET /api/dashboard/overview] Error:", err.message);
    return NextResponse.json({ error: "Gagal memuat ringkasan dashboard." }, { status: 500 });
  }
}

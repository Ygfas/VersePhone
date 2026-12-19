import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import {
  escapeLike,
  isPaidStatus,
  PAID_STATUS_LIST,
  resolvePeriodBounds,
  toIdr,
} from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const period = searchParams.get("period") || "";
  const from = (searchParams.get("from") || "").trim();
  const to = (searchParams.get("to") || "").trim();
  const status = (searchParams.get("status") || "").trim();
  const q = (searchParams.get("q") || "").trim();

  try {
    const conditions = [];
    const params = [];
    let labelFrom = from || "Awal";
    let labelTo = to || "Sekarang";

    if (period) {
      const bounds = resolvePeriodBounds(period, from, to);
      if (bounds.startSql && bounds.endSql) {
        conditions.push("p.waktu_pembayaran >= ? AND p.waktu_pembayaran <= ?");
        params.push(bounds.startSql, bounds.endSql);
        labelFrom = bounds.from;
        labelTo = bounds.to;
      }
    } else {
      if (from) {
        conditions.push("p.waktu_pembayaran >= ?");
        params.push(`${from} 00:00:00`);
      }
      if (to) {
        conditions.push("p.waktu_pembayaran <= ?");
        params.push(`${to} 23:59:59`);
      }
    }

    if (status && status !== "Semua") {
      if (status === "PAID") {
        conditions.push(`t.status IN (${PAID_STATUS_LIST.map(() => "?").join(",")})`);
        params.push(...PAID_STATUS_LIST);
      } else {
        conditions.push("t.status = ?");
        params.push(status);
      }
    }

    if (q) {
      const like = `%${escapeLike(q)}%`;
      conditions.push(
        "(t.kode_transaksi LIKE ? ESCAPE '\\\\\\\\' OR pr.nama LIKE ? ESCAPE '\\\\\\\\' OR pr.jenis LIKE ? ESCAPE '\\\\\\\\' OR f.first_name LIKE ? ESCAPE '\\\\\\\\' OR f.user_name LIKE ? ESCAPE '\\\\\\\\')"
      );
      params.push(like, like, like, like, like);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [rows] = await pool.query(
      `SELECT
         t.kode_transaksi,
         t.status,
         COALESCE(t.qty, 1) AS qty,
         pr.nama AS brand_produk,
         COALESCE(pr.jenis, pr.nama) AS nama_produk,
         dp.RAM,
         dp.ROM,
         dp.harga,
         COALESCE(NULLIF(CONCAT_WS(' ', f.first_name, f.user_name), ''), 'Pelanggan') AS pembeli,
         f.alamat,
         f.no_tlp_or_email AS kontak,
         p.waktu_pembayaran
       FROM transaksi t
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       LEFT JOIN produk pr ON dp.id_produk = pr.id_produk
       LEFT JOIN form_transaksi f ON t.id_form = f.id_form
       LEFT JOIN pembayaran p ON t.id_pembayaran = p.id_pembayaran
       ${whereClause}
       ORDER BY t.id_transaksi DESC`,
      params
    );

    const wb = new ExcelJS.Workbook();
    wb.creator = "VersePhone Admin";
    wb.created = new Date();

    let paidCount = 0;
    let pendingCount = 0;
    let cancelledCount = 0;
    let netRevenue = 0;
    let totalUnits = 0;
    const productAgg = new Map();

    const trxTableRows = rows.map((r, idx) => {
      const qty = Number(r.qty) || 1;
      const hargaIdr = toIdr(r.harga);
      const orderIdr = hargaIdr * qty;
      const paid = isPaidStatus(r.status);
      const revenueIdr = paid ? orderIdr : 0;

      totalUnits += qty;

      if (paid) {
        paidCount += 1;
        netRevenue += revenueIdr;
        const pKey = r.nama_produk || r.brand_produk || "Produk";
        const cur =
          productAgg.get(pKey) || { produk: pKey, brand: r.brand_produk || "-", qty: 0, revenue: 0 };
        cur.qty += qty;
        cur.revenue += revenueIdr;
        productAgg.set(pKey, cur);
      } else if (r.status === "Pending") {
        pendingCount += 1;
      } else if (r.status === "Cancelled") {
        cancelledCount += 1;
      }

      let dateObj = null;
      if (r.waktu_pembayaran) {
        const parsed = new Date(`${String(r.waktu_pembayaran).replace(" ", "T")}+07:00`);
        if (!Number.isNaN(parsed.getTime())) dateObj = parsed;
      }

      const ramRom = [r.RAM ? `${r.RAM} GB` : null, r.ROM || null].filter(Boolean).join(" / ");

      return [
        idx + 1,
        r.kode_transaksi || "-",
        dateObj || r.waktu_pembayaran || "-",
        r.pembeli,
        r.kontak || "-",
        r.brand_produk || "-",
        r.nama_produk || r.brand_produk || "-",
        ramRom || "-",
        qty,
        hargaIdr,
        orderIdr,
        r.status,
        revenueIdr,
      ];
    });

    // Sheet 1: detail per HP / per pesanan — dibuka pertama supaya file
    // langsung memperlihatkan data HP seperti cetakan PDF, bukan total.
    const wsTrx = wb.addWorksheet("Transaksi", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    wsTrx.columns = [
      { key: "no", width: 6 },
      { key: "kode", width: 26 },
      { key: "waktu", width: 20 },
      { key: "pembeli", width: 22 },
      { key: "kontak", width: 22 },
      { key: "brand", width: 16 },
      { key: "produk", width: 30 },
      { key: "ramrom", width: 16 },
      { key: "qty", width: 7 },
      { key: "harga_satuan", width: 18 },
      { key: "nilai_order", width: 18 },
      { key: "status", width: 14 },
      { key: "pendapatan", width: 20 },
    ];

    if (trxTableRows.length > 0) {
      wsTrx.addTable({
        name: "TabelTransaksi",
        ref: "A1",
        headerRow: true,
        totalsRow: true,
        style: {
          theme: "TableStyleMedium2",
          showRowStripes: true,
        },
        columns: [
          { name: "No", totalsRowLabel: "Total", filterButton: false },
          { name: "Kode Transaksi", totalsRowFunction: "count", filterButton: true },
          { name: "Waktu Pembayaran", filterButton: true },
          { name: "Pelanggan", filterButton: true },
          { name: "Kontak", filterButton: true },
          { name: "Brand", filterButton: true },
          { name: "Model / HP", filterButton: true },
          { name: "RAM / ROM", filterButton: true },
          { name: "Qty", totalsRowFunction: "sum", filterButton: true },
          { name: "Harga Satuan (IDR)", filterButton: true },
          { name: "Nilai Order (IDR)", totalsRowFunction: "sum", filterButton: true },
          { name: "Status", filterButton: true },
          { name: "Pendapatan Diakui (IDR)", totalsRowFunction: "sum", filterButton: true },
        ],
        rows: trxTableRows,
      });

      for (let i = 2; i <= trxTableRows.length + 2; i += 1) {
        const row = wsTrx.getRow(i);
        row.getCell(3).numFmt = "dd/mm/yyyy hh:mm";
        row.getCell(10).numFmt = "#,##0";
        row.getCell(11).numFmt = "#,##0";
        row.getCell(13).numFmt = "#,##0";
      }
    } else {
      const h = wsTrx.addRow([
        "No",
        "Kode Transaksi",
        "Waktu Pembayaran",
        "Pelanggan",
        "Kontak",
        "Brand",
        "Model / HP",
        "RAM / ROM",
        "Qty",
        "Harga Satuan (IDR)",
        "Nilai Order (IDR)",
        "Status",
        "Pendapatan Diakui (IDR)",
      ]);
      h.font = { bold: true };
      wsTrx.addRow(["-", "Tidak ada transaksi pada periode ini", "-", "-", "-", "-", "-", "-", 0, 0, 0, "-", 0]);
    }

    // Sheet 2: Produk Terlaris (rekap per model HP)
    const wsProd = wb.addWorksheet("Produk Terlaris", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    wsProd.columns = [
      { width: 10 },
      { width: 30 },
      { width: 16 },
      { width: 14 },
      { width: 22 },
    ];
    const pHeader = wsProd.addRow(["Peringkat", "Produk", "Brand", "Unit Terjual", "Pendapatan (IDR)"]);
    pHeader.font = { bold: true, color: { argb: "FFFFFFFF" } };
    pHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };

    const sortedProd = Array.from(productAgg.values()).sort((a, b) => b.revenue - a.revenue);
    sortedProd.forEach((p, idx) => {
      const row = wsProd.addRow([idx + 1, p.produk, p.brand, p.qty, p.revenue]);
      row.getCell(5).numFmt = "#,##0";
    });

    // Sheet 3: Ringkasan (total di sheet paling belakang)
    const wsSummary = wb.addWorksheet("Ringkasan");
    wsSummary.columns = [{ width: 48 }, { width: 32 }];
    wsSummary.addRow(["Laporan Penjualan VersePhone", ""]);
    wsSummary.getRow(1).font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
    wsSummary.addRow(["Periode", `${labelFrom} s/d ${labelTo}`]);
    wsSummary.addRow(["Filter Status", status || "Semua"]);
    wsSummary.addRow([
      "Tanggal Cetak",
      new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date()),
    ]);
    wsSummary.addRow([]);
    const headerSummary = wsSummary.addRow(["Metrik", "Nilai"]);
    headerSummary.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerSummary.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };

    wsSummary.addRow(["Total Transaksi", rows.length]);
    wsSummary.addRow(["Total Unit HP", totalUnits]);
    wsSummary.addRow(["Pesanan Dibayar (Process/Shipped/Delivered/Success)", paidCount]);
    wsSummary.addRow(["Pesanan Pending", pendingCount]);
    wsSummary.addRow(["Pesanan Dibatalkan", cancelledCount]);
    const revRow = wsSummary.addRow(["Pendapatan Bersih (IDR)", netRevenue]);
    revRow.getCell(2).numFmt = "#,##0";
    revRow.font = { bold: true };

    const buffer = await wb.xlsx.writeBuffer();
    const safeFrom = String(labelFrom).replace(/[^0-9]/g, "") || "all";
    const safeTo = String(labelTo).replace(/[^0-9]/g, "") || "now";
    const filename = `laporan-transaksi-${safeFrom}-${safeTo}.xlsx`;

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    console.error("Export Excel Error:", e.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

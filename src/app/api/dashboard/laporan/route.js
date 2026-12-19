import { NextResponse } from "next/server";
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

const SORT_MAP = {
  newest: "t.id_transaksi DESC",
  oldest: "t.id_transaksi ASC",
  total_desc: "dp.harga DESC, t.id_transaksi DESC",
  total_asc: "dp.harga ASC, t.id_transaksi DESC",
  status_asc: "t.status ASC, t.id_transaksi DESC",
  status_desc: "t.status DESC, t.id_transaksi DESC",
  customer_asc: "pembeli ASC, t.id_transaksi DESC",
  customer_desc: "pembeli DESC, t.id_transaksi DESC",
};

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const period = searchParams.get("period") || "";
  const from = (searchParams.get("from") || "").trim();
  const to = (searchParams.get("to") || "").trim();
  const status = (searchParams.get("status") || "").trim();
  const q = (searchParams.get("q") || "").trim();
  const sortKey = searchParams.get("sort") || "newest";
  const structured = searchParams.get("structured") === "1";

  try {
    const conditions = [];
    const params = [];

    if (period) {
      const bounds = resolvePeriodBounds(period, from, to);
      if (bounds.startSql && bounds.endSql) {
        conditions.push("pem.waktu_pembayaran >= ? AND pem.waktu_pembayaran <= ?");
        params.push(bounds.startSql, bounds.endSql);
      }
    } else {
      if (from) {
        conditions.push("pem.waktu_pembayaran >= ?");
        params.push(`${from} 00:00:00`);
      }
      if (to) {
        conditions.push("pem.waktu_pembayaran <= ?");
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
        "(t.kode_transaksi LIKE ? ESCAPE '\\\\' OR pr.nama LIKE ? ESCAPE '\\\\' OR pr.jenis LIKE ? ESCAPE '\\\\' OR f.first_name LIKE ? ESCAPE '\\\\' OR f.user_name LIKE ? ESCAPE '\\\\')"
      );
      params.push(like, like, like, like, like);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderBy = SORT_MAP[sortKey] || SORT_MAP.newest;

    const [rows] = await pool.query(
      `SELECT
         t.id_transaksi,
         t.kode_transaksi,
         t.status,
         pr.id_produk,
         pr.nama AS brand_produk,
         COALESCE(pr.jenis, pr.nama) AS nama_produk,
         d.harga,
         COALESCE(NULLIF(CONCAT_WS(' ', f.first_name, f.user_name), ''), 'Pelanggan') AS pembeli,
         f.alamat,
         f.no_tlp_or_email AS kontak,
         pem.waktu_pembayaran
       FROM transaksi t
       LEFT JOIN detail_produk d ON t.id_detail_produk = d.id_detail_produk
       LEFT JOIN produk pr ON d.id_produk = pr.id_produk
       LEFT JOIN form_transaksi f ON t.id_form = f.id_form
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       ${whereClause}
       ORDER BY ${orderBy}`,
      params
    );

    if (!structured) {
      return NextResponse.json(rows);
    }

    let grossRevenue = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let cancelledCount = 0;

    const items = rows.map((r) => {
      const hargaIdr = toIdr(r.harga);
      const paid = isPaidStatus(r.status);
      if (paid) {
        grossRevenue += hargaIdr;
        paidCount += 1;
      } else if (r.status === "Pending") {
        pendingCount += 1;
      } else if (r.status === "Cancelled") {
        cancelledCount += 1;
      }
      return {
        id_transaksi: r.id_transaksi,
        kode_transaksi: r.kode_transaksi,
        status: r.status,
        isPaid: paid,
        nama_produk: r.nama_produk || "Produk VersePhone",
        brand_produk: r.brand_produk || "-",
        pembeli: r.pembeli,
        kontak: r.kontak || "-",
        alamat: r.alamat || "-",
        harga: Number(r.harga || 0),
        hargaIdr,
        waktu_pembayaran: r.waktu_pembayaran || "-",
      };
    });

    return NextResponse.json({
      summary: {
        totalTransactions: items.length,
        paidCount,
        pendingCount,
        cancelledCount,
        grossRevenue,
        netRevenue: grossRevenue,
      },
      items,
    });
  } catch (e) {
    console.error("GET /api/dashboard/laporan Error:", e.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";
import { toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

// Notifikasi pembeli diturunkan langsung dari status transaksi, jadi selalu
// ikut sinkron ketika admin mengubah status pesanan.
const STATUS_META = {
  Pending: { type: "order_pending", title: "Menunggu pembayaran" },
  Success: { type: "order_paid", title: "Pembayaran berhasil" },
  Process: { type: "order_process", title: "Pesanan sedang diproses" },
  Shipped: { type: "order_shipped", title: "Pesanan dalam pengiriman" },
  Delivered: { type: "order_delivered", title: "Pesanan telah diterima" },
  Cancelled: { type: "order_cancelled", title: "Pesanan dibatalkan" },
};

export async function GET(req) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    // Migrasi tabel boleh gagal (mis. ALTER khusus MariaDB di DB produksi).
    // Notifikasi tetap dilayani selama tabel yang dipakai di bawah sudah ada.
    await ensureAdminTables().catch((e) =>
      console.warn("[notifications] init tabel dilewati:", e.message)
    );

    const [[trxRows], [readRows], [pengumumanRows]] = await Promise.all([
      pool.query(
        `SELECT t.id_transaksi, t.kode_transaksi, t.status, t.metode, t.total_bayar,
                COALESCE(pr.jenis, pr.nama, 'Produk') AS nama,
                dp.harga, pem.waktu_pembayaran
         FROM transaksi t
         LEFT JOIN (SELECT id_transaksi, MIN(id_item) AS id_item FROM order_item GROUP BY id_transaksi) omin
           ON omin.id_transaksi = t.id_transaksi
         LEFT JOIN order_item oi ON oi.id_item = omin.id_item
         LEFT JOIN detail_produk dp ON dp.id_detail_produk = COALESCE(oi.id_detail_produk, t.id_detail_produk)
         LEFT JOIN produk pr ON dp.id_produk = pr.id_produk
         LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
         WHERE t.id_user = ?
         ORDER BY t.id_transaksi DESC
         LIMIT 50`,
        [user.id_user]
      ),
      pool.query("SELECT notif_key FROM user_notification_reads WHERE id_user = ?", [user.id_user]),
      pool.query(
        `SELECT id_pengumuman, title, body, route, created_at
           FROM pengumuman ORDER BY id_pengumuman DESC LIMIT 20`
      ).catch((e) => {
        console.warn("[notifications] pengumuman dilewati:", e.message);
        return [[]];
      }),
    ]);

    const readSet = new Set(readRows.map((r) => r.notif_key));
    const rupiah = new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
    });

    const orderItems = trxRows.map((r) => {
      const status = STATUS_META[r.status] ? r.status : "Pending";
      const meta = STATUS_META[status];
      const key = `order:${r.id_transaksi}:${status.toLowerCase()}`;

      const nominal = Number(r.total_bayar) > 0 ? Number(r.total_bayar) : toIdr(r.harga);
      return {
        key,
        type: meta.type,
        title: meta.title,
        body: `${r.nama} • ${rupiah.format(nominal)}`,
        detail: `Pesanan ${r.kode_transaksi}`,
        orderCode: r.kode_transaksi,
        orderId: r.id_transaksi,
        metode: r.metode || null,
        timestamp: r.waktu_pembayaran || null,
        isRead: readSet.has(key),
        target: { route: "/history" },
      };
    });

    const promoItems = pengumumanRows.map((p) => {
      const key = `pengumuman:${p.id_pengumuman}`;
      return {
        key,
        type: "pengumuman",
        title: p.title,
        body: p.body,
        detail: null,
        orderCode: null,
        orderId: null,
        metode: null,
        timestamp: p.created_at || null,
        isRead: readSet.has(key),
        target: { route: p.route || "/notifikasi" },
      };
    });

    const items = [...promoItems, ...orderItems];

    return NextResponse.json({
      unreadCount: items.filter((n) => !n.isRead).length,
      items,
    });
  } catch (e) {
    console.error("GET /api/notifications Error:", e.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

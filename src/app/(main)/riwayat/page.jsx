import Link from "next/link";
import Image from "next/image";
import { cookies } from "next/headers";
import pool from "@/lib/db";
import { verifyAuthToken } from "@/lib/auth-token";

export const dynamic = "force-dynamic";

const STATUS_STYLE = {
  Pending: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  Process: "bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300",
  Shipped: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300",
  Delivered: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  Success: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  Cancelled: "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300",
};

const rupiah = (n) => `Rp ${(Number(n) || 0).toLocaleString("id-ID")}`;

export default async function RiwayatPage() {
  const user = verifyAuthToken((await cookies()).get("user_session")?.value);
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <p className="font-bold">Silakan login untuk melihat riwayat pesanan.</p>
        <Link href="/login?callbackUrl=%2Friwayat" className="text-blue-600 underline">Login</Link>
      </div>
    );
  }

  const [rows] = await pool.query(
    `SELECT t.kode_transaksi, t.status, t.metode, t.qty, t.diskon, t.resi,
            dp.harga, dp.RAM, dp.ROM,
            p.id_produk, COALESCE(p.jenis, p.nama) AS nama_produk, p.nama AS brand
       FROM transaksi t
       LEFT JOIN detail_produk dp ON dp.id_detail_produk = t.id_detail_produk
       LEFT JOIN produk p ON p.id_produk = dp.id_produk
      WHERE t.id_user = ?
      ORDER BY t.id_transaksi DESC
      LIMIT 50`,
    [user.id_user]
  );

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <h1 className="text-3xl font-black tracking-tighter mb-8">Riwayat Pesanan</h1>

      {rows.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 rounded-[24px] p-10 text-center border border-slate-200/70 dark:border-white/10">
          <p className="text-muted-foreground">Belum ada pesanan.</p>
          <Link href="/products" className="inline-block mt-4 text-blue-600 font-semibold underline">
            Mulai belanja
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => {
            const total = Math.round(Number(r.harga || 0) * 1000000) * (Number(r.qty) || 1) - Number(r.diskon || 0);
            return (
              <div
                key={r.kode_transaksi}
                className="bg-white dark:bg-neutral-900 rounded-[24px] p-5 border border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="w-16 h-16 rounded-xl bg-slate-50 dark:bg-neutral-800 p-1 flex items-center justify-center shrink-0">
                  {r.id_produk ? (
                    <Image
                      src={`/api/product/image/${r.id_produk}`}
                      alt={r.nama_produk || "Produk"}
                      width={64}
                      height={64}
                      className="object-contain"
                    />
                  ) : null}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${STATUS_STYLE[r.status] || STATUS_STYLE.Pending}`}>
                      {r.status}
                    </span>
                    <span className="text-xs text-muted-foreground">{r.kode_transaksi}</span>
                  </div>
                  <p className="font-bold truncate">{r.nama_produk || r.brand || "Pesanan"}</p>
                  <p className="text-xs text-muted-foreground">
                    {[r.RAM && `${r.RAM}GB`, r.ROM, r.metode, r.qty && `${r.qty} unit`].filter(Boolean).join(" · ")}
                  </p>
                </div>

                <div className="sm:text-right">
                  <p className="font-black text-blue-600">{rupiah(total)}</p>
                  <Link href={`/payment?order_id=${encodeURIComponent(r.kode_transaksi)}`} className="text-xs font-semibold text-muted-foreground hover:text-blue-600">
                    Lihat pembayaran
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

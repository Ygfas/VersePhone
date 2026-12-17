import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import pool from "@/lib/db";
import { verifyAuthToken } from "@/lib/auth-token";

export const dynamic = "force-dynamic";

const ALUR = ["Pending", "Process", "Shipped", "Delivered"];
const LABEL = {
  Pending: "Menunggu pembayaran",
  Process: "Sedang diproses",
  Shipped: "Dalam pengiriman",
  Delivered: "Selesai",
  Success: "Selesai",
  Cancelled: "Dibatalkan",
};
const WARNA = {
  Pending: "bg-amber-500",
  Process: "bg-blue-500",
  Shipped: "bg-indigo-500",
  Delivered: "bg-emerald-500",
  Success: "bg-emerald-500",
  Cancelled: "bg-red-500",
};

const rupiah = (n) => `Rp ${(Number(n) || 0).toLocaleString("id-ID")}`;

export default async function DetailPesananPage({ params }) {
  const { kode } = await params;
  const user = verifyAuthToken((await cookies()).get("user_session")?.value);

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <p className="font-bold">Silakan login untuk melihat pesanan.</p>
        <Link href={`/login?callbackUrl=${encodeURIComponent(`/riwayat/${kode}`)}`} className="text-blue-600 underline">
          Login
        </Link>
      </div>
    );
  }

  const [[trx]] = await pool.query(
    `SELECT t.kode_transaksi, t.id_user, t.status, t.metode, t.qty, t.voucher, t.diskon, t.resi,
            dp.harga, dp.RAM, dp.ROM, dp.warna,
            p.id_produk, p.nama AS brand, COALESCE(p.jenis, p.nama) AS nama_produk,
            f.first_name, f.no_tlp_or_email, f.alamat,
            pem.waktu_pembayaran,
            a.label_alamat, a.nama_penerima, a.no_hp_penerima, a.kota_kecamatan, a.kode_pos
       FROM transaksi t
       LEFT JOIN detail_produk dp ON dp.id_detail_produk = t.id_detail_produk
       LEFT JOIN produk p ON p.id_produk = dp.id_produk
       LEFT JOIN form_transaksi f ON f.id_form = t.id_form
       LEFT JOIN pembayaran pem ON pem.id_pembayaran = t.id_pembayaran
       LEFT JOIN alamat_user a ON a.id_alamat = t.id_alamat
      WHERE t.kode_transaksi = ?
      LIMIT 1`,
    [String(kode)]
  );

  if (!trx) notFound();
  if (user.role !== "admin" && Number(trx.id_user) !== Number(user.id_user)) notFound();

  const warna = String(trx.warna || "").replace(/^warna\s*/i, "");
  const harga = Math.round(Number(trx.harga || 0) * 1000000);
  const total = harga * (Number(trx.qty) || 1) - Number(trx.diskon || 0);
  const status = String(trx.status || "Pending");
  const langkah = ALUR.indexOf(status);
  const batal = status === "Cancelled";

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tighter">Pesanan {trx.kode_transaksi}</h1>
          <Link href="/riwayat" className="text-sm font-semibold text-blue-600">← Riwayat</Link>
        </div>

        {/* Timeline status */}
        <div className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10">
          <div className="flex items-center gap-2 mb-6">
            <span className={`text-white text-[11px] font-bold px-2.5 py-1 rounded-full ${WARNA[status] || "bg-neutral-500"}`}>
              {LABEL[status] || status}
            </span>
            {trx.resi && <span className="text-xs text-muted-foreground">Resi: {trx.resi}</span>}
          </div>

          {batal ? (
            <p className="text-sm text-red-600 font-semibold">
              Pesanan dibatalkan. Kalau sudah terlanjur membayar, hubungi admin dengan kode di atas.
            </p>
          ) : (
            <ol className="flex items-center justify-between gap-2">
              {ALUR.map((step, i) => {
                const lewat = i <= langkah;
                return (
                  <li key={step} className="flex-1 flex flex-col items-center gap-2 text-center">
                    <div className={`h-2 w-full rounded-full ${lewat ? "bg-primary" : "bg-neutral-200 dark:bg-neutral-800"}`} />
                    <span className={`text-[11px] font-bold ${lewat ? "text-primary" : "text-muted-foreground"}`}>
                      {LABEL[step]}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Produk */}
        <div className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10">
          <h2 className="font-bold mb-4">Produk</h2>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-xl bg-slate-50 dark:bg-neutral-800 p-1 flex items-center justify-center shrink-0">
              {trx.id_produk ? (
                <Image
                  src={`/api/product/image/${trx.id_produk}`}
                  alt={trx.nama_produk || "Produk"}
                  width={80}
                  height={80}
                  className="object-contain"
                />
              ) : null}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold uppercase text-blue-600">{trx.brand}</p>
              <p className="font-bold truncate">{trx.nama_produk}</p>
              <p className="text-xs text-muted-foreground">
                {[trx.RAM && `${trx.RAM}GB`, trx.ROM, warna, `${trx.qty || 1} unit`].filter(Boolean).join(" · ")}
              </p>
            </div>
            <p className="font-black text-blue-600 shrink-0">{rupiah(harga * (Number(trx.qty) || 1))}</p>
          </div>

          <dl className="mt-5 pt-4 border-t border-border text-sm space-y-1">
            <div className="flex justify-between"><dt>Metode</dt><dd className="font-semibold">{trx.metode || "-"}</dd></div>
            {Number(trx.diskon) > 0 && (
              <div className="flex justify-between text-emerald-600">
                <dt>Diskon {trx.voucher ? `(${trx.voucher})` : ""}</dt>
                <dd className="font-semibold">-{rupiah(trx.diskon)}</dd>
              </div>
            )}
            <div className="flex justify-between text-base pt-1">
              <dt className="font-bold">Total</dt>
              <dd className="font-black text-blue-600">{rupiah(total)}</dd>
            </div>
          </dl>
        </div>

        {/* Alamat */}
        <div className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10">
          <h2 className="font-bold mb-3">Alamat Pengiriman</h2>
          <p className="text-sm">{trx.nama_penerima || trx.first_name} · {trx.no_hp_penerima || trx.no_tlp_or_email}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {[trx.alamat, trx.kota_kecamatan, trx.kode_pos].filter(Boolean).join(", ") || "-"}
          </p>
          {trx.waktu_pembayaran && (
            <p className="text-xs text-muted-foreground mt-3">Waktu pembayaran: {trx.waktu_pembayaran}</p>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href={`/payment?order_id=${encodeURIComponent(trx.kode_transaksi)}`}
            className="px-6 py-3 rounded-2xl bg-primary text-primary-foreground font-bold"
          >
            Lihat / lanjutkan pembayaran
          </Link>
          <Link href="/products" className="px-6 py-3 rounded-2xl border border-border font-bold">
            Belanja lagi
          </Link>
        </div>
      </div>
    </div>
  );
}

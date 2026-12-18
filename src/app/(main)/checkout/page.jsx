"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useCart, removeItem } from "@/lib/cart-store";

const rupiah = (n) => `Rp ${(Number(n) || 0).toLocaleString("id-ID")}`;

function CheckoutForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const cart = useCart();

  const ids = useMemo(() => {
    const raw = searchParams.get("items") || "";
    return raw.split(",").map(Number).filter(Boolean);
  }, [searchParams]);

  const lines = useMemo(
    () => cart.filter((i) => ids.includes(Number(i.id_detail_produk))),
    [cart, ids]
  );

  const [user, setUser] = useState(null);
  const [alamatList, setAlamatList] = useState([]);
  const [form, setForm] = useState({
    nama_penerima: "",
    no_hp_penerima: "",
    alamat_lengkap: "",
    kota_kecamatan: "",
    metode: "midtrans",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setUser(d?.user || null))
      .catch(() => {});

    fetch("/api/alamat")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!Array.isArray(rows) || rows.length === 0) return;
        setAlamatList(rows);
        const utama = rows.find((a) => Number(a.is_primary) === 1) || rows[0];
        setForm((f) => ({
          ...f,
          nama_penerima: utama.nama_penerima || "",
          no_hp_penerima: utama.no_hp_penerima || "",
          alamat_lengkap: utama.alamat_lengkap || "",
          kota_kecamatan: utama.kota_kecamatan || "",
        }));
      })
      .catch(() => {});
  }, []);

  const [voucherInput, setVoucherInput] = useState("");
  const [voucher, setVoucher] = useState({ kode: "", diskon: 0, pesan: "" });
  const [cek, setCek] = useState(false);

  const subtotal = lines.reduce((acc, i) => acc + i.harga * i.qty, 0);
  const total = Math.max(0, subtotal - voucher.diskon);

  // Diskon dihitung server (validateVoucher); angka dari klien tidak dipercaya,
  // /api/payment akan menghitung ulang saat pesanan dibuat.
  const pakaiVoucher = async () => {
    const kode = voucherInput.trim().toUpperCase();
    if (!kode) return setVoucher({ kode: "", diskon: 0, pesan: "" });

    setCek(true);
    try {
      const qs = new URLSearchParams({ kode, subtotal: String(subtotal), ongkir: "0" });
      const res = await fetch(`/api/voucher?${qs}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valid) {
        setVoucher({ kode: "", diskon: 0, pesan: data.error || "Voucher tidak bisa dipakai." });
        return;
      }
      setVoucher({ kode: data.kode, diskon: Number(data.diskon) || 0, pesan: "" });
    } catch {
      setVoucher({ kode: "", diskon: 0, pesan: "Gagal memeriksa voucher." });
    } finally {
      setCek(false);
    }
  };

  const pilihAlamat = (id) => {
    const a = alamatList.find((x) => String(x.id_alamat) === String(id));
    if (!a) return;
    setForm((f) => ({
      ...f,
      nama_penerima: a.nama_penerima || "",
      no_hp_penerima: a.no_hp_penerima || "",
      alamat_lengkap: a.alamat_lengkap || "",
      kota_kecamatan: a.kota_kecamatan || "",
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!lines.length) return setError("Tidak ada produk yang dipilih.");
    if (!window.confirm(`Bayar ${rupiah(total)} sekarang?`)) return;

    setSubmitting(true);
    try {
      // Payload mengikuti kontrak mobile; rincian varian ditambah lewat
      // id_detail_produk supaya order_item menyimpan item yang tepat.
      const first = lines[0];
      const payload = {
        id_produk: first.id_produk,
        first_name: form.nama_penerima,
        user_name: user?.username || form.nama_penerima,
        alamat: [form.alamat_lengkap, form.kota_kecamatan].filter(Boolean).join(", "),
        no_tlp_or_email: form.no_hp_penerima || user?.email || "",
        payment_type: form.metode === "cod" ? "cod" : "all",
        price: total,
        shipping_cost: 0,
        admin_fee: 0,
        discount: voucher.diskon,
        voucher_code: voucher.kode || undefined,
        id_user: user?.id_user,
        id_alamat: alamatList[0]?.id_alamat || null,
        items: lines.map((i) => ({
          id: i.id_produk,
          id_detail_produk: i.id_detail_produk,
          name: i.nama_produk,
          price: i.harga,
          qty: i.qty,
        })),
      };

      const res = await fetch("/api/payment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || `Gagal membuat pesanan (${res.status})`);

      // Keranjang yang sudah dibayar dikosongkan baris per baris.
      for (const line of lines) await removeItem(line.id_detail_produk);

      if (data.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }
      router.push("/riwayat");
    } catch (err) {
      setError(err.message || "Gagal memproses pesanan.");
    } finally {
      setSubmitting(false);
    }
  };

  if (lines.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-lg font-bold">Tidak ada produk untuk di-checkout.</p>
        <Link href="/cart" className="text-blue-600 font-semibold underline">Kembali ke keranjang</Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <h1 className="text-3xl font-black tracking-tighter mb-8">Checkout</h1>

      <form onSubmit={submit} className="grid lg:grid-cols-[1.4fr_1fr] gap-8">
        <div className="space-y-6">
          <section className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10">
            <h2 className="font-bold mb-4">Alamat Pengiriman</h2>

            {alamatList.length > 0 && (
              <select
                onChange={(e) => pilihAlamat(e.target.value)}
                className="w-full mb-4 rounded-xl border border-input bg-background px-3 py-2 text-sm"
                defaultValue={alamatList.find((a) => Number(a.is_primary) === 1)?.id_alamat || alamatList[0].id_alamat}
              >
                {alamatList.map((a) => (
                  <option key={a.id_alamat} value={a.id_alamat}>
                    {a.label_alamat} — {a.nama_penerima}
                  </option>
                ))}
              </select>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <input
                required
                placeholder="Nama penerima"
                value={form.nama_penerima}
                onChange={(e) => setForm({ ...form, nama_penerima: e.target.value })}
                className="rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="No HP"
                value={form.no_hp_penerima}
                onChange={(e) => setForm({ ...form, no_hp_penerima: e.target.value })}
                className="rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
              <textarea
                required
                placeholder="Alamat lengkap"
                value={form.alamat_lengkap}
                onChange={(e) => setForm({ ...form, alamat_lengkap: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-input bg-background px-3 py-2 text-sm min-h-24"
              />
              <input
                placeholder="Kota / kecamatan"
                value={form.kota_kecamatan}
                onChange={(e) => setForm({ ...form, kota_kecamatan: e.target.value })}
                className="rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
              <Link href="/alamat" className="text-sm text-blue-600 font-semibold self-center">
                Kelola alamat
              </Link>
            </div>
          </section>

          <section className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10">
            <h2 className="font-bold mb-4">Metode Pembayaran</h2>
            <label className="flex items-center gap-3 py-2">
              <input
                type="radio"
                name="metode"
                value="midtrans"
                checked={form.metode === "midtrans"}
                onChange={() => setForm({ ...form, metode: "midtrans" })}
              />
              <span className="text-sm">Midtrans (transfer bank, e-wallet, kartu)</span>
            </label>
            <label className="flex items-center gap-3 py-2">
              <input
                type="radio"
                name="metode"
                value="cod"
                checked={form.metode === "cod"}
                onChange={() => setForm({ ...form, metode: "cod" })}
              />
              <span className="text-sm">Bayar di tempat (COD)</span>
            </label>
          </section>
        </div>

        <aside className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10 h-fit">
          <h2 className="font-bold mb-4">Ringkasan</h2>
          <div className="space-y-3 mb-4">
            {lines.map((i) => (
              <div key={i.id_detail_produk} className="flex gap-3 items-center">
                <Image src={i.image} alt={i.nama_produk} width={48} height={48} className="rounded-lg object-contain bg-slate-50 p-1" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{i.nama_produk}</p>
                  <p className="text-xs text-muted-foreground">{i.RAM}/{i.ROM} · {i.qty}x</p>
                </div>
                <span className="text-sm font-bold">{rupiah(i.harga * i.qty)}</span>
              </div>
            ))}
          </div>
          <div className="border-t pt-3 flex justify-between text-sm">
            <span>Subtotal</span>
            <span>{rupiah(subtotal)}</span>
          </div>

          <div className="mt-3">
            <label htmlFor="voucher" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Kode Voucher
            </label>
            <div className="flex gap-2 mt-1">
              <input
                id="voucher"
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                placeholder="mis. UIPONY1"
                className="flex-1 rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={pakaiVoucher}
                disabled={cek}
                className="px-4 rounded-xl border border-primary text-primary text-sm font-bold disabled:opacity-60"
              >
                {cek ? "…" : "Pakai"}
              </button>
            </div>
            {voucher.pesan && <p className="text-xs text-red-600 font-semibold mt-1">{voucher.pesan}</p>}
            {voucher.kode && (
              <p className="text-xs text-emerald-600 font-semibold mt-1">
                {voucher.kode} dipakai · hemat {rupiah(voucher.diskon)}
              </p>
            )}
          </div>

          {voucher.diskon > 0 && (
            <div className="flex justify-between text-sm mt-2 text-emerald-600 font-semibold">
              <span>Diskon</span>
              <span>-{rupiah(voucher.diskon)}</span>
            </div>
          )}
          <div className="flex justify-between font-black text-lg mt-2">
            <span>Total</span>
            <span className="text-blue-600">{rupiah(total)}</span>
          </div>

          {error && <p className="mt-4 text-xs text-red-600 font-semibold">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="mt-6 w-full py-4 rounded-2xl bg-primary text-primary-foreground font-bold disabled:opacity-60"
          >
            {submitting ? "Memproses…" : "Bayar Sekarang"}
          </button>
        </aside>
      </form>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm text-muted-foreground">Memuat checkout…</div>}>
      <CheckoutForm />
    </Suspense>
  );
}

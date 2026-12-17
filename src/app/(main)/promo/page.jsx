"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Copy, Check, TicketPercent } from "lucide-react";

const rupiah = (n) => `Rp ${(Number(n) || 0).toLocaleString("id-ID")}`;

function labelVoucher(v) {
  if (v.tipe === "persen") return `${v.nilai}%`;
  if (v.tipe === "ongkir") return "Gratis ongkir";
  return rupiah(v.nilai);
}

function syarat(v) {
  const bagian = [];
  if (v.min_belanja > 0) bagian.push(`min. belanja ${rupiah(v.min_belanja)}`);
  if (v.maks_diskon) bagian.push(`maks. potongan ${rupiah(v.maks_diskon)}`);
  if (v.reset_harian) bagian.push("sekali per hari");
  if (v.sisa_kuota != null) bagian.push(`sisa ${v.sisa_kuota} pemakaian`);
  if (v.berakhir) {
    const tgl = new Date(v.berakhir);
    if (!Number.isNaN(tgl.getTime())) {
      bagian.push(`s/d ${tgl.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`);
    }
  }
  return bagian.join(" · ");
}

export default function PromoPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    fetch("/api/voucher?all=1")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(Array.isArray(d.items) ? d.items : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const salin = async (kode) => {
    try {
      await navigator.clipboard.writeText(kode);
      setCopied(kode);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setCopied("");
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <h1 className="text-3xl font-black tracking-tighter mb-2">Promo</h1>
      <p className="text-sm text-muted-foreground mb-8">
        Salin kode, lalu tempel di halaman checkout sebelum membayar.
      </p>

      {loading && <p className="text-sm text-muted-foreground">Memuat promo…</p>}

      {!loading && items.length === 0 && (
        <div className="bg-white dark:bg-neutral-900 rounded-[24px] p-10 text-center border border-slate-200/70 dark:border-white/10">
          <TicketPercent size={44} className="mx-auto text-neutral-300 mb-4" />
          <p className="text-muted-foreground">Belum ada promo aktif sekarang.</p>
          <Link href="/products" className="inline-block mt-4 text-blue-600 font-semibold underline">
            Lihat produk
          </Link>
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map((v) => (
          <div
            key={v.kode}
            className="bg-white dark:bg-neutral-900 rounded-[24px] p-5 border border-slate-200/70 dark:border-white/10 flex flex-col gap-3"
          >
            <div className="flex items-center gap-2">
              <TicketPercent size={18} className="text-blue-600" />
              <span className="text-xs font-bold uppercase text-blue-600">{v.tipe === "ongkir" ? "Gratis Ongkir" : "Potongan"}</span>
            </div>

            <p className="text-2xl font-black tracking-tight">{labelVoucher(v)}</p>

            <div className="flex items-center gap-2">
              <code className="flex-1 text-center font-mono text-sm font-bold py-2 rounded-lg bg-slate-100 dark:bg-neutral-800 tracking-widest">
                {v.kode}
              </code>
              <button
                onClick={() => salin(v.kode)}
                className="p-2 rounded-lg border border-border text-muted-foreground hover:text-blue-600"
                aria-label={`Salin kode ${v.kode}`}
              >
                {copied === v.kode ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
              </button>
            </div>

            {syarat(v) && <p className="text-xs text-muted-foreground">{syarat(v)}</p>}

            <Link href="/products" className="mt-auto text-xs font-semibold text-blue-600">
              Pakai promo →
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}

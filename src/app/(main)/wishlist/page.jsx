"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Heart, Trash2 } from "lucide-react";

const rupiah = (n) => `Rp ${(Number(n) || 0).toLocaleString("id-ID")}`;

export default function WishlistPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () =>
    fetch("/api/wishlist")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch(() => {});

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, []);

  const hapus = async (idProduk) => {
    setRows((prev) => prev.filter((r) => r.id_produk !== idProduk));
    await fetch(`/api/wishlist?id_produk=${idProduk}`, { method: "DELETE" });
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <h1 className="text-3xl font-black tracking-tighter mb-8">Wishlist</h1>

      {loading && <p className="text-sm text-muted-foreground">Memuat wishlist…</p>}

      {!loading && rows.length === 0 && (
        <div className="bg-white dark:bg-neutral-900 rounded-[24px] p-10 text-center border border-slate-200/70 dark:border-white/10">
          <Heart size={48} className="mx-auto text-neutral-200 mb-4" />
          <p className="text-muted-foreground">Belum ada produk favorit.</p>
          <Link href="/products" className="inline-block mt-4 text-blue-600 font-semibold underline">
            Jelajahi produk
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-6">
        {rows.map((r) => (
          <div key={r.id_produk} className="bg-white dark:bg-neutral-900 rounded-[24px] p-4 border border-slate-200/70 dark:border-white/10">
            <Link href={`/products/${r.id_produk}`} className="block">
              <div className="bg-slate-50 dark:bg-neutral-800 rounded-xl p-4 flex justify-center">
                <Image src={r.image} alt={r.nama_produk} width={160} height={160} className="object-contain h-32 w-auto" />
              </div>
              <p className="text-xs text-blue-600 font-bold uppercase mt-3">{r.brand}</p>
              <p className="font-bold truncate">{r.nama_produk}</p>
              <p className="font-black text-blue-600 mt-1">{rupiah(r.harga)}</p>
            </Link>
            <button
              onClick={() => hapus(r.id_produk)}
              className="mt-3 flex items-center gap-2 text-xs font-semibold text-neutral-400 hover:text-red-500"
            >
              <Trash2 size={14} /> Hapus
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

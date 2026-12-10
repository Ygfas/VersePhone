"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Plus, RefreshCw, Trash2, ArrowUpRight } from "lucide-react";

function formatDate(value) {
  if (!value) return "-";
  const d = new Date(String(value).replace(" ", "T") + "+07:00");
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotifikasiListPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/pengumuman", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal memuat notifikasi.");
      setItems(data.items || []);
    } catch (e) {
      setError(e.message || "Gagal memuat notifikasi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (item) => {
    if (
      !confirm(
        `Hapus notifikasi "${item.title}"?\nNotifikasi ini juga hilang dari daftar Notifikasi di aplikasi pengguna.`
      )
    ) {
      return;
    }
    setDeletingId(item.id_pengumuman);
    try {
      const res = await fetch(`/api/dashboard/pengumuman?id=${item.id_pengumuman}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menghapus notifikasi.");
      setItems((prev) => prev.filter((i) => i.id_pengumuman !== item.id_pengumuman));
    } catch (e) {
      alert(e.message || "Gagal menghapus notifikasi.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Notifikasi</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Semua notifikasi biasa yang sudah dikirim dan tampil di daftar Notifikasi aplikasi pengguna.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50"
          >
            <RefreshCw size={12} /> {loading ? "Memuat..." : "Muat ulang"}
          </button>
          <Link
            href="/dashboard/notifikasi/buat"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-gray-900 rounded-lg hover:bg-gray-800"
          >
            <Plus size={12} /> Buat Notifikasi
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-4 text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-4 py-3">
          <span>{error}</span>
          <button onClick={load} className="font-medium underline">
            Coba lagi
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="divide-y divide-gray-50">
            {[0, 1, 2].map((i) => (
              <div key={i} className="px-5 py-4 animate-pulse">
                <div className="h-3 w-40 bg-gray-100 rounded" />
                <div className="h-2.5 w-72 bg-gray-50 rounded mt-2" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto w-11 h-11 rounded-full bg-gray-50 flex items-center justify-center">
              <Bell size={18} className="text-gray-300" />
            </div>
            <p className="text-sm font-medium text-gray-700 mt-3">Belum ada notifikasi biasa</p>
            <p className="text-xs text-gray-400 mt-1">
              Notifikasi biasa adalah pengumuman yang muncul di daftar Notifikasi app pengguna.
            </p>
            <Link
              href="/dashboard/notifikasi/buat"
              className="inline-flex items-center gap-1.5 mt-4 px-3 py-2 text-xs font-medium text-white bg-gray-900 rounded-lg hover:bg-gray-800"
            >
              <Plus size={12} /> Buat notifikasi pertama
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-gray-50">
            {items.map((item) => (
              <li key={item.id_pengumuman} className="flex items-start gap-3 px-5 py-4">
                <div className="mt-0.5 flex-shrink-0 w-8 h-8 rounded-full bg-green-50 flex items-center justify-center">
                  <Bell size={14} className="text-green-600" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium text-gray-900 truncate">{item.title}</p>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                      {item.route || "/notifikasi"}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1 line-clamp-2">{item.body}</p>
                  <p className="text-[10px] text-gray-400 mt-1.5">{formatDate(item.created_at)}</p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Link
                    href="/dashboard/notifikasi/buat"
                    title="Buat notifikasi baru"
                    className="p-2 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-gray-900"
                  >
                    <ArrowUpRight size={14} />
                  </Link>
                  <button
                    onClick={() => handleDelete(item)}
                    disabled={deletingId === item.id_pengumuman}
                    title="Hapus notifikasi"
                    className="p-2 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-[11px] text-gray-400">
        {items.length > 0 ? `${items.length} notifikasi tersimpan. ` : ""}
        Ingin notifikasi muncul sebagai banner di HP? Kirim dari menu Buat Notifikasi.
      </p>
    </div>
  );
}

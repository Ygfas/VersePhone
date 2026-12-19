"use client";
import { useEffect, useState, useCallback } from "react";
import { Search, RefreshCw, Check, X, Trash2, Star } from "lucide-react";
import Image from "next/image";

const FILTERS = [
  ["semua", "Semua"],
  ["pending", "Menunggu"],
  ["approved", "Disetujui"],
  ["rejected", "Ditolak"],
];

const STATUS_BADGE = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-red-50 text-red-700 border-red-200",
};

const STATUS_LABEL = {
  pending: "Menunggu",
  approved: "Disetujui",
  rejected: "Ditolak",
};

const formatTanggal = (v) =>
  v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-";

export default function ReviewPage() {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0 });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("semua");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  // Ambil semua status sekaligus: counts dari API hanya dihitung dari item yang
  // dikembalikan, jadi filter status dilakukan di klien agar angka tab tetap benar.
  const load = useCallback(async (q = "") => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard/reviews?status=semua&q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setRows(Array.isArray(data.items) ? data.items : []);
      setCounts(data.counts || { pending: 0, approved: 0, rejected: 0 });
    } catch (_) {
      setRows([]);
      setCounts({ pending: 0, approved: 0, rejected: 0 });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const moderate = async (r, status) => {
    setBusyId(r.id_review);
    try {
      const res = await fetch("/api/dashboard/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_review: r.id_review, status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal memperbarui ulasan.");
      load(query);
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
    setBusyId(null);
  };

  const handleDelete = async (r) => {
    if (!confirm("Hapus ulasan ini? Tindakan ini permanen.")) return;
    setBusyId(r.id_review);
    try {
      const res = await fetch(`/api/dashboard/reviews?id=${r.id_review}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menghapus ulasan.");
      load(query);
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
    setBusyId(null);
  };

  const visible = filter === "semua" ? rows : rows.filter((r) => r.status === filter);

  const chipCount = (value) =>
    value === "semua"
      ? counts.pending + counts.approved + counts.rejected
      : counts[value] || 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Moderasi Ulasan</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {counts.pending} ulasan menunggu persetujuan
          </p>
        </div>
        <button
          onClick={() => load(query)}
          className="p-2 rounded-lg hover:bg-gray-50 text-gray-400"
          title="Muat ulang"
        >
          <RefreshCw size={16} />
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(query);
          }}
          className="flex gap-2 flex-1"
        >
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari produk, username, komentar..."
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400 bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800"
          >
            Cari
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={`px-3 py-1.5 text-xs rounded-full border transition-colors ${
                filter === value
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50"
              }`}
            >
              {label} ({chipCount(value)})
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-gray-100 py-12 text-center text-xs text-gray-400">
          Memuat ulasan...
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-100 py-12 text-center text-xs text-gray-400">
          Tidak ada ulasan
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <div key={r.id_review} className="bg-white rounded-xl border border-gray-100 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">
                    {r.produk || "Produk dihapus"}
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {r.username || "Pengguna dihapus"} · {formatTanggal(r.created_at)}
                  </p>
                </div>
                <span
                  className={`shrink-0 text-xs px-2 py-0.5 rounded-full border font-medium ${
                    STATUS_BADGE[r.status] || "bg-gray-50 text-gray-600 border-gray-200"
                  }`}
                >
                  {STATUS_LABEL[r.status] || r.status}
                </span>
              </div>

              <div className="flex items-center gap-0.5 mt-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={12}
                    className={n <= r.rating ? "text-amber-400 fill-amber-400" : "text-gray-200"}
                  />
                ))}
                <span className="text-xs text-gray-500 ml-1">{r.rating}/5</span>
              </div>

              <div className="flex gap-3 mt-2">
                {r.fotoUrl && (
                  <Image width={0} height={0} sizes="100vw" unoptimized
                    src={r.fotoUrl}
                    alt={`Foto ulasan ${r.id_review}`}
                    className="w-20 h-20 rounded-lg object-cover border border-gray-100 shrink-0"
                    onError={(e) => (e.target.style.display = "none")}
                  />
                )}
                <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line">
                  {r.komentar || <span className="text-gray-400 italic">Tanpa komentar</span>}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-gray-50">
                <button
                  onClick={() => moderate(r, "approved")}
                  disabled={busyId === r.id_review || r.status === "approved"}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 transition-colors"
                >
                  <Check size={13} /> Setujui
                </button>
                <button
                  onClick={() => moderate(r, "rejected")}
                  disabled={busyId === r.id_review || r.status === "rejected"}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-40 transition-colors"
                >
                  <X size={13} /> Tolak
                </button>
                <button
                  onClick={() => handleDelete(r)}
                  disabled={busyId === r.id_review}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-gray-200 text-gray-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 disabled:opacity-40 transition-colors"
                >
                  <Trash2 size={13} /> Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

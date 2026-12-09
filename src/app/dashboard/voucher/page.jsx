"use client";
import { useEffect, useState, useCallback } from "react";
import { Plus, Pencil, Trash2, X, RefreshCw, Search, Power } from "lucide-react";
import { formatPrice } from "@/lib/products";

const FILTERS = [
  ["semua", "Semua"],
  ["aktif", "Aktif"],
  ["nonaktif", "Nonaktif"],
  ["belum_mulai", "Belum mulai"],
  ["kedaluwarsa", "Kedaluwarsa"],
  ["habis", "Habis"],
];

const STATUS_BADGE = {
  aktif: "bg-emerald-50 text-emerald-700 border-emerald-200",
  nonaktif: "bg-gray-50 text-gray-600 border-gray-200",
  belum_mulai: "bg-blue-50 text-blue-700 border-blue-200",
  kedaluwarsa: "bg-red-50 text-red-700 border-red-200",
  habis: "bg-amber-50 text-amber-700 border-amber-200",
};

const STATUS_LABEL = {
  aktif: "Aktif",
  nonaktif: "Nonaktif",
  belum_mulai: "Belum mulai",
  kedaluwarsa: "Kedaluwarsa",
  habis: "Habis",
};

const EMPTY_FORM = {
  kode: "",
  tipe: "nominal",
  nilai: "",
  min_belanja: "",
  maks_diskon: "",
  mulai: "",
  berakhir: "",
  kuota: "",
  reset_harian: false,
  aktif: true,
};

const formatTanggal = (ymd) =>
  ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString("id-ID") : "-";

export default function VoucherPage() {
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("semua");
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'create' | 'edit'
  const [form, setForm] = useState(EMPTY_FORM);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async (q = "", st = "semua") => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/dashboard/voucher?q=${encodeURIComponent(q)}&status=${encodeURIComponent(st)}`
      );
      const data = await res.json();
      setRows(Array.isArray(data.items) ? data.items : []);
    } catch (_) {
      setRows([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load(query, status);
  }, [load, query, status]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditId(null);
    setError("");
    setModal("create");
  };

  const openEdit = (v) => {
    setForm({
      kode: v.kode || "",
      tipe: v.tipe || "nominal",
      nilai: String(v.nilai ?? ""),
      min_belanja: String(v.min_belanja ?? ""),
      maks_diskon: v.maks_diskon == null ? "" : String(v.maks_diskon),
      mulai: v.mulai || "",
      berakhir: v.berakhir || "",
      kuota: v.kuota == null ? "" : String(v.kuota),
      reset_harian: Boolean(v.reset_harian),
      aktif: Boolean(v.aktif),
    });
    setEditId(v.id_voucher);
    setError("");
    setModal("edit");
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    const body = {
      kode: form.kode.trim().toUpperCase(),
      tipe: form.tipe,
      nilai: form.tipe === "ongkir" ? 0 : Number(form.nilai),
      min_belanja: form.min_belanja === "" ? 0 : Number(form.min_belanja),
      maks_diskon:
        form.tipe !== "nominal" && form.maks_diskon !== "" ? Number(form.maks_diskon) : null,
      mulai: form.mulai,
      berakhir: form.berakhir,
      kuota: form.kuota === "" ? null : Number(form.kuota),
      reset_harian: Boolean(form.reset_harian),
      aktif: form.aktif,
    };
    try {
      const res = await fetch(
        modal === "create" ? "/api/dashboard/voucher" : `/api/dashboard/voucher/${editId}`,
        {
          method: modal === "create" ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan voucher.");
      setModal(null);
      load(query, status);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  };

  const toggleAktif = async (v) => {
    setBusyId(v.id_voucher);
    try {
      const res = await fetch(`/api/dashboard/voucher/${v.id_voucher}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aktif: !v.aktif }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal mengubah status voucher.");
      load(query, status);
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
    setBusyId(null);
  };

  const handleDelete = async (v) => {
    if (!confirm(`Hapus voucher ${v.kode}?`)) return;
    setBusyId(v.id_voucher);
    try {
      const res = await fetch(`/api/dashboard/voucher/${v.id_voucher}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menghapus voucher.");
      load(query, status);
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
    setBusyId(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Manajemen Voucher</h2>
          <p className="text-xs text-gray-400 mt-0.5">{rows.length} voucher</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => load(query, status)}
            className="p-2 rounded-lg hover:bg-gray-50 text-gray-400"
          >
            <RefreshCw size={16} />
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800 transition-colors"
          >
            <Plus size={15} /> Tambah Voucher
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(query, status);
          }}
          className="flex gap-2 flex-1"
        >
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kode voucher..."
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
              onClick={() => setStatus(value)}
              className={`px-3 py-1.5 text-xs rounded-full border transition-colors ${
                status === value
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                {["Kode", "Tipe", "Nilai", "Min belanja", "Masa berlaku", "Kuota", "Status", "Aksi"].map(
                  (h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-medium text-gray-500">
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-gray-400">
                    Memuat data...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-gray-400">
                    Belum ada voucher
                  </td>
                </tr>
              ) : (
                rows.map((v) => (
                  <tr key={v.id_voucher} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-gray-800">{v.kode}</td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {v.tipe === "persen" ? "Persen" : v.tipe === "ongkir" ? "Gratis ongkir" : "Nominal"}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-700">
                      {v.tipe === "persen"
                        ? `${v.nilai}%`
                        : v.tipe === "ongkir"
                        ? "Ongkir penuh"
                        : formatPrice(v.nilai)}
                      {v.tipe !== "nominal" && v.maks_diskon ? (
                        <span className="block text-[11px] text-gray-400">
                          maks {formatPrice(v.maks_diskon)}
                        </span>
                      ) : null}
                      {v.reset_harian ? (
                        <span className="block text-[11px] text-emerald-600">reset harian</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {v.min_belanja > 0 ? formatPrice(v.min_belanja) : "-"}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                      {formatTanggal(v.mulai)} - {formatTanggal(v.berakhir)}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {v.kuota == null ? "∞" : `${v.terpakai}/${v.kuota}`}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border font-medium ${
                          STATUS_BADGE[v.status] || "bg-gray-50 text-gray-600 border-gray-200"
                        }`}
                      >
                        {STATUS_LABEL[v.status] || v.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEdit(v)}
                          className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                          title="Edit voucher"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => toggleAktif(v)}
                          disabled={busyId === v.id_voucher}
                          className={`p-1.5 rounded-md transition-colors disabled:opacity-40 ${
                            v.aktif
                              ? "hover:bg-amber-50 text-gray-400 hover:text-amber-600"
                              : "hover:bg-emerald-50 text-gray-400 hover:text-emerald-600"
                          }`}
                          title={v.aktif ? "Nonaktifkan" : "Aktifkan"}
                        >
                          <Power size={13} />
                        </button>
                        <button
                          onClick={() => handleDelete(v)}
                          disabled={busyId === v.id_voucher}
                          className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors disabled:opacity-40"
                          title="Hapus voucher"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
              <h3 className="font-semibold text-gray-900 text-sm">
                {modal === "create" ? "Tambah Voucher" : "Edit Voucher"}
              </h3>
              <button onClick={() => setModal(null)}>
                <X size={16} className="text-gray-400" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 px-6 py-4 grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="text-xs text-gray-500 mb-1 block">Kode Voucher</label>
                <input
                  value={form.kode}
                  onChange={(e) => setForm({ ...form, kode: e.target.value.toUpperCase() })}
                  placeholder="HEMAT10"
                  maxLength={30}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 font-mono"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Tipe</label>
                <select
                  value={form.tipe}
                  onChange={(e) => {
                    const tipe = e.target.value;
                    setForm({
                      ...form,
                      tipe,
                      reset_harian: tipe === "ongkir" ? true : form.reset_harian,
                    });
                  }}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400 bg-white"
                >
                  <option value="nominal">Potongan harga — Nominal (Rp)</option>
                  <option value="persen">Potongan harga — Persen (%)</option>
                  <option value="ongkir">Gratis ongkir</option>
                </select>
              </div>
              {form.tipe !== "ongkir" ? (
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">
                    Nilai {form.tipe === "persen" ? "(%)" : "(Rp)"}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.nilai}
                    onChange={(e) => setForm({ ...form, nilai: e.target.value })}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                  />
                </div>
              ) : (
                <div className="flex items-end text-xs text-gray-400 pb-2">
                  Potongan = biaya kirim pesanan.
                </div>
              )}
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Min Belanja (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={form.min_belanja}
                  onChange={(e) => setForm({ ...form, min_belanja: e.target.value })}
                  placeholder="0"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              {form.tipe !== "nominal" ? (
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">
                    Maks Diskon (opsional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.maks_diskon}
                    onChange={(e) => setForm({ ...form, maks_diskon: e.target.value })}
                    placeholder="Tanpa batas"
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                  />
                </div>
              ) : (
                <div className="hidden lg:block" />
              )}
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Mulai</label>
                <input
                  type="date"
                  value={form.mulai}
                  onChange={(e) => setForm({ ...form, mulai: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Berakhir</label>
                <input
                  type="date"
                  value={form.berakhir}
                  onChange={(e) => setForm({ ...form, berakhir: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Kuota (opsional)</label>
                <input
                  type="number"
                  min="1"
                  value={form.kuota}
                  onChange={(e) => setForm({ ...form, kuota: e.target.value })}
                  placeholder="Tanpa batas"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              <label className="col-span-2 flex items-center gap-2 text-sm text-gray-600 mt-1">
                <input
                  type="checkbox"
                  checked={form.reset_harian}
                  onChange={(e) => setForm({ ...form, reset_harian: e.target.checked })}
                  className="w-4 h-4 accent-gray-900"
                />
                Reset harian — tiap pelanggan bisa pakai sekali per hari
              </label>
              <label className="col-span-2 flex items-center gap-2 text-sm text-gray-600 mt-1">
                <input
                  type="checkbox"
                  checked={form.aktif}
                  onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
                  className="w-4 h-4 accent-gray-900"
                />
                Aktif
              </label>
              {error && (
                <p className="col-span-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
            </div>
            <div className="flex gap-2 px-6 py-4 border-t border-gray-100 shrink-0">
              <button
                onClick={() => setModal(null)}
                className="flex-1 py-2.5 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
              >
                Batal
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 py-2.5 bg-gray-900 text-white rounded-lg text-sm hover:bg-gray-800 disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

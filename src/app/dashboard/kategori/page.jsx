"use client";
import { useEffect, useState, useCallback } from "react";
import { Plus, Pencil, Trash2, X, RefreshCw } from "lucide-react";

const EMPTY_FORM = { nama: "", deskripsi: "" };

export default function KategoriPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | "create" | "edit"
  const [form, setForm] = useState(EMPTY_FORM);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard/kategori");
      const data = await res.json();
      setRows(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Fetch failed:", error);
      setRows([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditId(null);
    setFormError("");
    setModal("create");
  };

  const openEdit = (r) => {
    setForm({ nama: r.nama || "", deskripsi: r.deskripsi || "" });
    setEditId(r.id_kategori);
    setFormError("");
    setModal("edit");
  };

  const handleSave = async () => {
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(
        modal === "create" ? "/api/dashboard/kategori" : `/api/dashboard/kategori/${editId}`,
        {
          method: modal === "create" ? "POST" : "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan kategori.");
      setModal(null);
      load();
    } catch (err) {
      setFormError(err.message);
    }
    setSaving(false);
  };

  const handleDelete = async (row) => {
    if (!confirm(`Hapus kategori "${row.nama}"?`)) return;
    const res = await fetch(`/api/dashboard/kategori/${row.id_kategori}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Gagal menghapus kategori.");
      return;
    }
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Manajemen Kategori</h2>
          <p className="text-xs text-gray-400 mt-0.5">{rows.length} kategori</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => load()} className="p-2 rounded-lg hover:bg-gray-50 text-gray-400">
            <RefreshCw size={16} />
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800 transition-colors"
          >
            <Plus size={15} /> Tambah Kategori
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-3 text-center py-12 text-xs text-gray-400">Memuat...</div>
        ) : rows.length === 0 ? (
          <div className="col-span-3 text-center py-12 text-xs text-gray-400">Belum ada kategori</div>
        ) : (
          rows.map((r) => (
            <div key={r.id_kategori} className="bg-white rounded-xl border border-gray-100 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-gray-900 text-sm">{r.nama}</p>
                  <p className="text-xs text-gray-400 mt-0.5">/{r.slug}</p>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 whitespace-nowrap">
                  {r.jumlah_produk} produk
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-2 min-h-[16px]">{r.deskripsi || "-"}</p>
              <div className="flex justify-end gap-1 mt-3">
                <button
                  onClick={() => openEdit(r)}
                  className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                >
                  <Pencil size={13} />
                </button>
                <button
                  onClick={() => handleDelete(r)}
                  className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900 text-sm">
                {modal === "create" ? "Tambah Kategori" : "Edit Kategori"}
              </h3>
              <button onClick={() => setModal(null)}>
                <X size={16} className="text-gray-400" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Nama Kategori</label>
                <input
                  value={form.nama}
                  onChange={(e) => setForm({ ...form, nama: e.target.value })}
                  placeholder="Contoh: Aksesoris"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Deskripsi (opsional)</label>
                <textarea
                  rows={3}
                  value={form.deskripsi}
                  onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
                  placeholder="Keterangan singkat kategori"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              {formError ? <p className="text-xs text-red-500">{formError}</p> : null}
            </div>
            <div className="flex gap-2 px-6 py-4 border-t border-gray-100">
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

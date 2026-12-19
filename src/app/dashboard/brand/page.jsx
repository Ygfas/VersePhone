/* eslint-disable @next/next/no-img-element -- pratinjau blob:/URL relatif tidak didukung next/image */
"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { Plus, Pencil, Trash2, X, RefreshCw, ImageUp } from "lucide-react";

// CRUD brand: nama + logo (BLOB di tabel `brand`). Brand yang sudah dipakai
// produk tapi belum punya logo ditampilkan terpisah supaya tinggal tambah logo.
export default function BrandPage() {
  const [items, setItems] = useState([]);
  const [missing, setMissing] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'create' | 'edit'
  const [editId, setEditId] = useState(null);
  const [nama, setNama] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const previewRef = useRef(null);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard/brand");
      const data = await res.json();
      setItems(Array.isArray(data?.items) ? data.items : []);
      setMissing(Array.isArray(data?.missing) ? data.missing : []);
    } catch (_) {
      setItems([]);
      setMissing([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setPreview(null);
    setFile(null);
    setNama("");
    setEditId(null);
    setError("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const openCreate = (namaAwal = "") => {
    resetForm();
    setNama(namaAwal);
    setModal("create");
  };

  const openEdit = (b) => {
    resetForm();
    setEditId(b.id_brand);
    setNama(b.nama || "");
    setModal("edit");
  };

  const closeModal = () => {
    resetForm();
    setModal(null);
  };

  const pickFile = (f) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = f ? URL.createObjectURL(f) : null;
    setPreview(previewRef.current);
    setFile(f);
  };

  const handleSave = async () => {
    if (!nama.trim()) {
      setError("Nama brand wajib diisi.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("nama", nama.trim());
      if (file) fd.append("logo", file);
      const url = modal === "create" ? "/api/dashboard/brand" : `/api/dashboard/brand/${editId}`;
      const res = await fetch(url, { method: modal === "create" ? "POST" : "PUT", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan brand.");
      closeModal();
      load();
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  };

  const handleDelete = async (b) => {
    if (!confirm(`Hapus brand ${b.nama}? Logo brand ini ikut terhapus.`)) return;
    const res = await fetch(`/api/dashboard/brand/${b.id_brand}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Gagal menghapus brand.");
      return;
    }
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Brand</h2>
          <p className="text-xs text-gray-400 mt-0.5">{items.length} brand terdaftar</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="p-2 rounded-lg hover:bg-gray-50 text-gray-400" title="Muat ulang">
            <RefreshCw size={16} />
          </button>
          <button
            onClick={() => openCreate()}
            className="flex items-center gap-2 px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800 transition-colors"
          >
            <Plus size={15} /> Tambah Brand
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-xs text-gray-400">Memuat...</div>
      ) : items.length === 0 ? (
        <div className="text-center py-12 text-xs text-gray-400">Belum ada brand terdaftar</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((b) => (
            <div key={b.id_brand} className="bg-white rounded-xl border border-gray-100 p-4 flex items-center gap-4">
              <div className="w-16 h-16 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-center overflow-hidden shrink-0">
                {b.logoUrl ? (
                  <img src={b.logoUrl} alt={b.nama} className="max-w-full max-h-full object-contain p-1" />
                ) : (
                  <span className="text-sm font-black text-gray-400 uppercase">{String(b.nama || "").slice(0, 2)}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900 truncate">{b.nama}</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {b.produk_count > 0 ? `${b.produk_count} produk` : "Belum dipakai produk"}
                </p>
              </div>
              <div className="flex gap-1 shrink-0">
                <button
                  onClick={() => openEdit(b)}
                  className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                  title="Ubah brand"
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={() => handleDelete(b)}
                  className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                  title="Hapus brand"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && missing.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="text-sm font-semibold text-gray-900">Brand di produk yang belum punya logo</p>
          <p className="text-xs text-gray-400 mt-0.5">
            Nama brand ini ada di data produk tetapi belum terdaftar di tabel brand.
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            {missing.map((m) => (
              <button
                key={m.nama}
                onClick={() => openCreate(m.nama)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-colors"
              >
                <ImageUp size={13} />
                {m.nama}
                <span className="text-gray-400">({m.produk_count})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900 text-sm">
                {modal === "create" ? "Tambah Brand" : `Ubah Brand`}
              </h3>
              <button onClick={closeModal}>
                <X size={16} className="text-gray-400" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <div className="aspect-video bg-gray-50 rounded-lg overflow-hidden flex items-center justify-center">
                {preview || (modal === "edit" && items.find((b) => b.id_brand === editId)?.logoUrl) ? (
                  <img
                    src={preview || items.find((b) => b.id_brand === editId)?.logoUrl}
                    alt="Pratinjau logo"
                    className="max-w-full max-h-full object-contain p-2"
                  />
                ) : (
                  <div className="text-gray-300 text-xs flex flex-col items-center gap-1">
                    <ImageUp size={22} />
                    Belum ada logo
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Nama Brand</label>
                <input
                  type="text"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  maxLength={150}
                  placeholder="mis. Samsung"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">
                  Logo (JPG/PNG/WEBP, maks 4 MB{modal === "edit" ? " — kosongkan jika tidak diganti" : ", opsional"})
                </label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => pickFile(e.target.files?.[0] || null)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              {error && <p className="text-xs text-red-600">{error}</p>}
            </div>
            <div className="flex gap-2 px-6 py-4 border-t border-gray-100">
              <button
                onClick={closeModal}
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

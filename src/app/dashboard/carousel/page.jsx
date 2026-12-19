/* eslint-disable @next/next/no-img-element -- pratinjau blob:/URL relatif tidak didukung next/image */
"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { Plus, Trash2, X, RefreshCw, ImageUp, Pencil } from "lucide-react";

// CRUD slide carousel beranda. Tabel `carousel` hanya menyimpan gambar (BLOB),
// jadi create = upload gambar, edit = ganti gambar, delete = hapus slide.
export default function CarouselPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'create' | 'edit'
  const [editId, setEditId] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const previewRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard/carousel");
      const data = await res.json();
      setRows(Array.isArray(data) ? data : []);
    } catch (_) {
      setRows([]);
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
    setEditId(null);
  };

  const openCreate = () => {
    resetForm();
    setModal("create");
  };

  const openEdit = (r) => {
    resetForm();
    setEditId(r.id);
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
    if (!file) {
      alert("Pilih gambar slide terlebih dahulu.");
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("gambar", file);
      const url = modal === "create" ? "/api/dashboard/carousel" : `/api/dashboard/carousel/${editId}`;
      const res = await fetch(url, { method: modal === "create" ? "POST" : "PUT", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan slide.");
      closeModal();
      load();
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
    setSaving(false);
  };

  const handleDelete = async (id) => {
    if (!confirm("Hapus slide ini dari carousel beranda?")) return;
    const res = await fetch(`/api/dashboard/carousel/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Gagal menghapus slide.");
      return;
    }
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Carousel Beranda</h2>
          <p className="text-xs text-gray-400 mt-0.5">{rows.length} slide aktif</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="p-2 rounded-lg hover:bg-gray-50 text-gray-400">
            <RefreshCw size={16} />
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800 transition-colors"
          >
            <Plus size={15} /> Tambah Slide
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-3 text-center py-12 text-xs text-gray-400">Memuat...</div>
        ) : rows.length === 0 ? (
          <div className="col-span-3 text-center py-12 text-xs text-gray-400">
            Belum ada slide carousel
          </div>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="aspect-[16/9] bg-gray-50">
                {r.imageUrl ? (
                  <img
                    src={r.imageUrl}
                    alt={`Slide ${r.id}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-300 text-xs">
                    No Image
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-xs text-gray-400">Slide #{r.id}</span>
                <div className="flex gap-1">
                  <button
                    onClick={() => openEdit(r)}
                    className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                    title="Ganti gambar"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={() => handleDelete(r.id)}
                    className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                    title="Hapus slide"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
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
                {modal === "create" ? "Tambah Slide" : `Ganti Gambar Slide #${editId}`}
              </h3>
              <button onClick={closeModal}>
                <X size={16} className="text-gray-400" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <div className="aspect-[16/9] bg-gray-50 rounded-lg overflow-hidden flex items-center justify-center">
                {preview || (modal === "edit" && rows.find((r) => r.id === editId)?.imageUrl) ? (
                  <img
                    src={preview || rows.find((r) => r.id === editId)?.imageUrl}
                    alt="Pratinjau"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-gray-300 text-xs flex flex-col items-center gap-1">
                    <ImageUp size={22} />
                    Belum ada gambar
                  </div>
                )}
              </div>
              <label className="text-xs text-gray-500 block">Gambar Slide (JPG/PNG, maks 4 MB)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => pickFile(e.target.files?.[0] || null)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
              />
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
                disabled={saving || !file}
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

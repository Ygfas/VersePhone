/* eslint-disable @next/next/no-img-element -- pratinjau blob:/URL relatif tidak didukung next/image */
"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { Plus, Pencil, Trash2, X, RefreshCw, ImageUp } from "lucide-react";

const EMPTY_FORM = { title: "", text: "" };
const TITLE_MAX = 30;

// CRUD iklan_random — tiga kartu iklan acak di beranda (web & app).
export default function IklanPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'create' | 'edit'
  const [form, setForm] = useState(EMPTY_FORM);
  const [editId, setEditId] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const previewRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard/iklan");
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
    setForm(EMPTY_FORM);
    setEditId(null);
  };

  const openCreate = () => {
    resetForm();
    setModal("create");
  };

  const openEdit = (r) => {
    resetForm();
    setForm({ title: r.title || "", text: r.text || "" });
    setEditId(r.id_iklan);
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
    if (form.title.trim().length < 3) {
      alert("Judul iklan minimal 3 karakter.");
      return;
    }
    if (!file && modal === "create") {
      alert("Pilih gambar iklan terlebih dahulu.");
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("title", form.title.trim());
      fd.append("text", form.text);
      if (file) fd.append("gambar", file);

      const url = modal === "create" ? "/api/dashboard/iklan" : `/api/dashboard/iklan/${editId}`;
      const res = await fetch(url, { method: modal === "create" ? "POST" : "PUT", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan iklan.");
      closeModal();
      load();
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
    setSaving(false);
  };

  const handleDelete = async (id) => {
    if (!confirm("Hapus iklan ini?")) return;
    const res = await fetch(`/api/dashboard/iklan/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Gagal menghapus iklan.");
      return;
    }
    load();
  };

  const editRow = modal === "edit" ? rows.find((r) => r.id_iklan === editId) : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Iklan Random</h2>
          <p className="text-xs text-gray-400 mt-0.5">{rows.length} iklan tampil di beranda</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="p-2 rounded-lg hover:bg-gray-50 text-gray-400">
            <RefreshCw size={16} />
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800 transition-colors"
          >
            <Plus size={15} /> Tambah Iklan
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading ? (
          <div className="col-span-2 text-center py-12 text-xs text-gray-400">Memuat...</div>
        ) : rows.length === 0 ? (
          <div className="col-span-2 text-center py-12 text-xs text-gray-400">Belum ada iklan</div>
        ) : (
          rows.map((r) => (
            <div
              key={r.id_iklan}
              className="bg-white rounded-xl border border-gray-100 overflow-hidden flex"
            >
              <div className="w-32 shrink-0 bg-gray-50">
                {r.imageUrl ? (
                  <img src={r.imageUrl} alt={r.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-300 text-xs">
                    No Image
                  </div>
                )}
              </div>
              <div className="flex-1 p-3 min-w-0">
                <p className="font-semibold text-gray-900 text-sm truncate">{r.title}</p>
                <p className="text-xs text-gray-400 mt-1 line-clamp-3">{r.text}</p>
                <div className="flex gap-1 mt-2">
                  <button
                    onClick={() => openEdit(r)}
                    className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                    title="Edit iklan"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={() => handleDelete(r.id_iklan)}
                    className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                    title="Hapus iklan"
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
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
              <h3 className="font-semibold text-gray-900 text-sm">
                {modal === "create" ? "Tambah Iklan" : "Edit Iklan"}
              </h3>
              <button onClick={closeModal}>
                <X size={16} className="text-gray-400" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 px-6 py-4 space-y-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">
                  Judul (maks {TITLE_MAX} karakter)
                </label>
                <input
                  value={form.title}
                  maxLength={TITLE_MAX}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  {form.title.length}/{TITLE_MAX}
                </p>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Teks Iklan</label>
                <textarea
                  value={form.text}
                  onChange={(e) => setForm({ ...form, text: e.target.value })}
                  rows={4}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">
                  Gambar {modal === "edit" ? "(kosongkan bila tidak diganti)" : "(wajib)"}
                </label>
                <div className="aspect-[16/9] bg-gray-50 rounded-lg overflow-hidden flex items-center justify-center mb-2">
                  {preview || editRow?.imageUrl ? (
                    <img
                      src={preview || editRow.imageUrl}
                      alt="Pratinjau"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="text-gray-300 text-xs flex flex-col items-center gap-1">
                      <ImageUp size={22} />
                      Belum ada gambar
                    </div>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => pickFile(e.target.files?.[0] || null)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                />
              </div>
            </div>
            <div className="flex gap-2 px-6 py-4 border-t border-gray-100 shrink-0">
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

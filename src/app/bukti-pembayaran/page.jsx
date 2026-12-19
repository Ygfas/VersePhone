/* eslint-disable @next/next/no-img-element -- pratinjau blob:/URL relatif tidak didukung next/image */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import "../globals.css";

const MAX_BYTES = 4 * 1024 * 1024;

export default function BuktiPembayaranPage() {
  const [orderId, setOrderId] = useState("");
  const [idUser, setIdUser] = useState("");
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);

  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [fileError, setFileError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [sendError, setSendError] = useState("");
  const inputRef = useRef(null);

  // Baca parameter dari URL di sisi klien (halaman ini statis).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setOrderId(params.get("order_id") || "");
    setIdUser(params.get("id_user") || "");
  }, []);

  const load = useCallback(async (id) => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`/api/payment/proof?order_id=${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setInfo(data);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (orderId) load(orderId);
  }, [orderId, load]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const handleFile = (event) => {
    const selected = event.target.files?.[0];
    setFileError("");
    setSendError("");

    if (!selected) {
      setFile(null);
      setPreview("");
      return;
    }

    if (!selected.type.startsWith("image/")) {
      setFileError("File harus berupa gambar (JPG, PNG, atau WEBP).");
      setFile(null);
      setPreview("");
      return;
    }

    if (selected.size > MAX_BYTES) {
      setFileError("Ukuran gambar maksimal 4 MB.");
      setFile(null);
      setPreview("");
      return;
    }

    if (preview) URL.revokeObjectURL(preview);
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!file) {
      setFileError("Pilih gambar bukti pembayaran terlebih dahulu.");
      return;
    }

    setSending(true);
    setSendError("");

    try {
      const body = new FormData();
      body.append("order_id", orderId);
      if (idUser) body.append("id_user", idUser);
      body.append("bukti_pembayaran", file);

      const res = await fetch("/api/payment/proof", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setDone(true);
    } catch (err) {
      setSendError(err.message);
    } finally {
      setSending(false);
    }
  };

  const closeTab = () => {
    window.close();
    // Kalau tab tidak bisa ditutup (dibuka dari aplikasi), tampilkan petunjuk.
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-start justify-center px-4 py-8 font-sans">
      <div className="w-full max-w-md bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-gray-100">
          <p className="text-xs text-gray-400 uppercase tracking-wide">VersePhone</p>
          <h1 className="text-base font-semibold text-gray-900 mt-0.5">
            Unggah Bukti Pembayaran
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Bukti akan diverifikasi admin, lalu status pesanan berubah menjadi
            &quot;Diproses&quot;.
          </p>
        </div>

        {loading && (
          <p className="px-6 py-12 text-center text-xs text-gray-400">Memuat pesanan...</p>
        )}

        {!loading && loadError && (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-red-600">{loadError}</p>
            <p className="text-xs text-gray-400 mt-2">
              Pastikan link dibuka dari menu Riwayat Pesanan di aplikasi.
            </p>
          </div>
        )}

        {!loading && !loadError && info && (
          <>
            <div className="px-6 py-4 bg-gray-50/60 border-b border-gray-100 space-y-1.5">
              <div className="flex justify-between gap-4">
                <span className="text-xs text-gray-400">Kode Pesanan</span>
                <span className="text-xs font-mono text-gray-800 break-all text-right">
                  {info.order_id}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-xs text-gray-400">Produk</span>
                <span className="text-xs text-gray-800 text-right">
                  {info.nama_produk || "-"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-xs text-gray-400">Status</span>
                <span className="text-xs font-medium text-gray-800">{info.status}</span>
              </div>
            </div>

            {done ? (
              <div className="px-6 py-10 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 text-xl">
                  ✓
                </div>
                <p className="text-sm font-semibold text-gray-900">
                  Bukti pembayaran terkirim
                </p>
                <p className="text-xs text-gray-500 leading-relaxed">
                  Admin akan memeriksa bukti Anda. Status pesanan berubah menjadi
                  &quot;Diproses&quot; setelah disetujui.
                </p>
                <button
                  onClick={closeTab}
                  className="mt-2 w-full py-2.5 rounded-lg bg-gray-900 text-white text-sm font-medium hover:bg-gray-800"
                >
                  Tutup &amp; kembali ke aplikasi
                </button>
              </div>
            ) : info.paid ? (
              <div className="px-6 py-10 text-center space-y-2">
                <p className="text-sm font-semibold text-emerald-700">
                  Pesanan sudah dibayar
                </p>
                <p className="text-xs text-gray-500">
                  Status pesanan saat ini: {info.status}. Tidak perlu mengunggah bukti lagi.
                </p>
              </div>
            ) : (
              <form onSubmit={submit} className="px-6 py-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-2">
                    Gambar bukti transfer
                  </label>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFile}
                    className="block w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-gray-900 file:text-white file:text-xs hover:file:bg-gray-800"
                  />
                  <p className="text-[11px] text-gray-400 mt-1.5">
                    JPG / PNG / WEBP, maksimal 4 MB.
                  </p>
                </div>

                {preview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={preview}
                    alt="Pratinjau bukti pembayaran"
                    className="w-full max-h-64 object-contain rounded-lg border border-gray-100 bg-gray-50"
                  />
                )}

                {fileError && <p className="text-xs text-red-600">{fileError}</p>}
                {sendError && <p className="text-xs text-red-600">{sendError}</p>}

                <button
                  type="submit"
                  disabled={sending || !file}
                  className="w-full py-3 rounded-lg bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {sending ? "Mengirim..." : "Kirim Bukti Pembayaran"}
                </button>

                <p className="text-[11px] text-gray-400 leading-relaxed">
                  Setelah terkirim, buka kembali aplikasi VersePhone lalu tarik ke bawah
                  pada halaman Riwayat Pesanan untuk memperbarui status.
                </p>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}

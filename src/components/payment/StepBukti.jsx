/* eslint-disable @next/next/no-img-element -- pratinjau blob:/URL relatif tidak didukung next/image */
"use client";

import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";

// ─── STEP 3: Upload Bukti + Submit ────────────────────────────────────────────
function StepBukti({ info, product, productId, idDetailProduk, selectedColor, selectedStorage, onBack, onDone }) {
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const inputRef = useRef(null);

    const handleFile = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (!f.type.startsWith("image/")) {
            setError("File harus berupa gambar (JPG/PNG/WebP)");
            return;
        }
        if (f.size > 4 * 1024 * 1024) {
            setError("Ukuran file maksimal 4MB");
            return;
        }
        setError("");
        setFile(f);
        const reader = new FileReader();
        reader.onload = (ev) => setPreview(ev.target.result);
        reader.readAsDataURL(f);
    };

    const handleSubmit = async () => {
        if (!file) {
            setError("Bukti pembayaran wajib diupload");
            return;
        }
        setLoading(true);
        setError("");

        try {
            const fd = new FormData();
            fd.append("id_produk", productId);
            if (idDetailProduk) fd.append("id_detail_produk", String(idDetailProduk));
            fd.append("first_name", info.first_name);
            fd.append("user_name", info.user_name);
            fd.append("alamat", info.alamat);
            fd.append("no_tlp_or_email", info.no_tlp_or_email);
            fd.append("bukti_pembayaran", file);

            const res = await fetch("/api/payment", {
                method: "POST",
                body: fd,
            });

            const json = await res.json();

            if (!res.ok) throw new Error(json.error || "Gagal memproses transaksi");

            onDone(json.kode_transaksi);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            className="space-y-6 max-w-md mx-auto"
        >
            {/* Header Section */}
            <div className="text-center sm:text-left">
                <h2 className="text-2xl font-black tracking-tight text-white mb-2">
                    Upload Bukti Bayar
                </h2>
                <p className="text-zinc-400 text-sm leading-relaxed">
                    Kirim screenshot resi atau foto fisik bukti transfer QRIS Anda untuk validasi sistem.
                </p>
            </div>

            {/* Interactive Upload Zone Area */}
            <div
                onClick={() => !loading && inputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all relative overflow-hidden backdrop-blur-sm ${preview
                    ? "border-blue-500 bg-blue-500/5 shadow-lg shadow-blue-500/5"
                    : "border-zinc-800 hover:border-zinc-600 bg-zinc-900/30 hover:bg-zinc-900/50"
                    } ${loading ? "opacity-50 cursor-not-allowed" : ""}`}
            >
                <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFile}
                    className="hidden"
                    disabled={loading}
                />

                <AnimatePresence mode="wait">
                    {preview ? (
                        <motion.div
                            key="preview"
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            className="space-y-4"
                        >
                            <div className="relative mx-auto max-h-52 w-fit rounded-xl overflow-hidden shadow-md border border-zinc-800 bg-zinc-950 p-1">
                                <img
                                    src={preview}
                                    alt="Bukti pembayaran"
                                    className="max-h-48 rounded-lg object-contain block mx-auto"
                                />
                            </div>
                            <div>
                                <p className="text-blue-400 text-sm font-bold truncate max-w-[280px] mx-auto">
                                    {file?.name}
                                </p>
                                <p className="text-zinc-500 text-xs mt-1">
                                    Klik area ini kembali untuk mengganti gambar
                                </p>
                            </div>
                        </motion.div>
                    ) : (
                        <motion.div
                            key="empty"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="space-y-3.5 py-4"
                        >
                            <div className="w-14 h-14 mx-auto rounded-2xl bg-zinc-900 flex items-center justify-center border border-zinc-800 shadow-inner text-2xl group-hover:scale-110 transition-transform">
                                📸
                            </div>
                            <div>
                                <p className="text-zinc-200 font-bold text-sm tracking-wide">
                                    Pilih File atau Drop Disini
                                </p>
                                <p className="text-zinc-500 text-xs mt-1">
                                    Format: JPG, PNG, WebP &bull; Maksimal Ukuran 4MB
                                </p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Error Message Box */}
            {error && (
                <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3.5 text-red-400 text-sm flex items-start gap-3 backdrop-blur-sm"
                >
                    <span className="text-base leading-none bg-red-500/20 w-5 h-5 rounded-full flex items-center justify-center font-bold">!</span>
                    <div className="flex-1 leading-tight font-medium">{error}</div>
                </motion.div>
            )}

            {/* Form Actions Section */}
            <div className="grid grid-cols-2 gap-3 pt-2">
                <motion.button
                    whileTap={{ scale: 0.98 }}
                    onClick={onBack}
                    disabled={loading}
                    className="py-3.5 border border-zinc-800 text-zinc-400 font-bold rounded-xl hover:bg-zinc-900 hover:text-white transition-all text-sm tracking-wide disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    ← Kembali
                </motion.button>
                <motion.button
                    whileTap={{ scale: 0.98 }}
                    onClick={handleSubmit}
                    disabled={loading || !file}
                    className={`py-3.5 font-bold rounded-xl transition-all text-sm tracking-wide shadow-md ${!loading && file
                        ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/10"
                        : "bg-zinc-900 text-zinc-600 border border-zinc-800/80 cursor-not-allowed"
                        }`}
                >
                    {loading ? (
                        <span className="flex items-center justify-center gap-2.5">
                            <svg
                                className="animate-spin w-4 h-4 text-white"
                                fill="none"
                                viewBox="0 0 24 24"
                            >
                                <circle
                                    className="opacity-25"
                                    cx="12"
                                    cy="12"
                                    r="10"
                                    stroke="currentColor"
                                    strokeWidth="4"
                                />
                                <path
                                    className="opacity-75"
                                    fill="currentColor"
                                    d="M4 12a8 8 0 018-8v8H4z"
                                />
                            </svg>
                            Memproses...
                        </span>
                    ) : (
                        "Konfirmasi Pesanan ✓"
                    )}
                </motion.button>
            </div>
        </motion.div>
    );
}


export default StepBukti;

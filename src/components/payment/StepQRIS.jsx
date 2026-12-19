/* eslint-disable @next/next/no-img-element -- pratinjau blob:/URL relatif tidak didukung next/image */
"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { formatPrice } from "./shared";

// ─── STEP 2: Pembayaran QRIS ──────────────────────────────────────────────────
function StepQRIS({ info, product, onBack, onNext }) {
    const [confirmed, setConfirmed] = useState(false);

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
                    Scan & Bayar
                </h2>
                <p className="text-zinc-400 text-sm leading-relaxed">
                    Scan QR code di bawah menggunakan aplikasi dompet digital atau mobile banking kamu.
                </p>
            </div>

            {/* Konfirmasi Data Pengiriman */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden backdrop-blur-md shadow-xl">
                <div className="px-4 py-3 bg-zinc-800/40 border-b border-zinc-800">
                    <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Informasi Pengiriman
                    </p>
                </div>
                <div className="divide-y divide-zinc-800/60 text-sm">
                    {[
                        {
                            label: "Nama",
                            value: `${info.first_name} ${info.user_name}`,
                        },
                        { label: "Kontak", value: info.no_tlp_or_email },
                        { label: "Alamat", value: info.alamat },
                    ].map(({ label, value }) => (
                        <div key={label} className="flex gap-4 px-4 py-3.5 items-start hover:bg-zinc-800/20 transition-colors">
                            <span className="text-zinc-500 w-16 font-medium shrink-0">{label}</span>
                            <span className="text-zinc-200 flex-1 break-words leading-relaxed">{value}</span>
                        </div>
                    ))}
                </div>
            </div>

            {/* QRIS Code Card */}
            <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.15 }}
                className="bg-white rounded-2xl p-6 mx-auto w-fit shadow-2xl ring-4 ring-zinc-900 flex flex-col items-center"
            >
                {/* QRIS Header Simulation */}
                <div className="w-full flex justify-between items-center mb-4 border-b border-zinc-100 pb-2">
                    <span className="text-[10px] font-black tracking-widest text-zinc-800 bg-zinc-100 px-2 py-0.5 rounded">QRIS</span>
                    <span className="text-[9px] font-bold text-zinc-400">GPN</span>
                </div>

                {/* QR Code Canvas Layout */}
                <img src="./qr/qr.jpeg" alt="" />
                <p className="text-center text-zinc-900 font-black text-sm mt-4 tracking-wide">
                    QRIS VersePhone
                </p>
                <p className="text-center text-zinc-500 text-xs mt-0.5 font-medium">
                    Mendukung semua aplikasi e-wallet & e-banking
                </p>
            </motion.div>

            {/* Total Payment Banner */}
            <div className="bg-gradient-to-r from-blue-950/40 to-zinc-900/40 border border-blue-500/20 rounded-xl px-4 py-3.5 flex items-center gap-3.5 backdrop-blur-sm">
                <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center text-xl shrink-0 border border-blue-500/20">
                    💡
                </div>
                <div className="flex-1">
                    <p className="text-blue-400 text-sm font-bold">
                        Total Tagihan:{" "}
                        <span className="text-white text-base ml-1 font-black">
                            {product ? formatPrice(product.price) : "—"}
                        </span>
                    </p>
                    <p className="text-zinc-400 text-xs mt-0.5 leading-relaxed">
                        Selesaikan pembayaran lalu lanjut ke langkah berikutnya untuk upload bukti transaksi.
                    </p>
                </div>
            </div>

            {/* Custom Interactive Checkbox */}
            <label className="flex items-center gap-3.5 cursor-pointer select-none group bg-zinc-900/30 hover:bg-zinc-900/60 p-3 rounded-xl border border-transparent hover:border-zinc-800 transition-all">
                <div
                    onClick={() => setConfirmed(!confirmed)}
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all shrink-0 ${confirmed
                        ? "bg-blue-600 border-blue-600 shadow-md shadow-blue-600/30 scale-105"
                        : "border-zinc-600 group-hover:border-zinc-400"
                        }`}
                >
                    {confirmed && (
                        <svg
                            className="w-3 h-3 text-white"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={3.5}
                                d="M5 13l4 4L19 7"
                            />
                        </svg>
                    )}
                </div>
                <span className="text-zinc-300 text-sm font-medium group-hover:text-white transition-colors">
                    Saya konfirmasi sudah membayar sesuai total tagihan
                </span>
            </label>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-3 pt-2">
                <motion.button
                    whileTap={{ scale: 0.98 }}
                    onClick={onBack}
                    className="py-3.5 border border-zinc-800 text-zinc-400 font-bold rounded-xl hover:bg-zinc-900 hover:text-white transition-all text-sm tracking-wide"
                >
                    ← Kembali
                </motion.button>
                <motion.button
                    whileTap={{ scale: 0.98 }}
                    onClick={onNext}
                    disabled={!confirmed}
                    className={`py-3.5 font-bold rounded-xl transition-all text-sm tracking-wide shadow-md ${confirmed
                        ? "bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/10"
                        : "bg-zinc-900 text-zinc-600 border border-zinc-800/80 cursor-not-allowed"
                        }`}
                >
                    Upload Bukti →
                </motion.button>
            </div>
        </motion.div>
    );
}


export default StepQRIS;

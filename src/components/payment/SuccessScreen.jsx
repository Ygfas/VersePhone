"use client";

import { motion } from "framer-motion";

// ─── Success Screen ───────────────────────────────────────────────────────────
function SuccessScreen({ kodeTransaksi, product, onReset }) {
    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center space-y-6 py-8"
        >
            <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 20, delay: 0.1 }}
                className="w-20 h-20 bg-emerald-500/10 border-2 border-emerald-500 rounded-full flex items-center justify-center mx-auto"
            >
                <svg
                    className="w-10 h-10 text-emerald-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2.5}
                        d="M5 13l4 4L19 7"
                    />
                </svg>
            </motion.div>

            <div>
                <h1 className="text-2xl font-black text-white mb-2">
                    Pesanan Berhasil! 🎉
                </h1>
                <p className="text-zinc-400 text-sm">
                    {product?.title} sedang kami proses
                </p>
            </div>

            <div className="bg-zinc-900/60 border border-emerald-500/30 rounded-2xl p-6 space-y-3">
                <p className="text-zinc-500 text-xs uppercase tracking-widest font-bold">
                    Kode Transaksi
                </p>
                <p className="text-2xl font-black text-emerald-400 font-mono tracking-widest">
                    {kodeTransaksi}
                </p>
                <p className="text-zinc-500 text-xs">
                    Simpan kode ini sebagai referensi pesanan kamu
                </p>
            </div>

            <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl p-4 text-sm text-left space-y-2">
                <p className="text-zinc-300 font-semibold">📋 Status Pesanan</p>
                <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
                    <span className="text-yellow-400 text-xs font-bold">PENDING</span>
                    <span className="text-zinc-500 text-xs">
                        — menunggu verifikasi pembayaran
                    </span>
                </div>
                <p className="text-zinc-600 text-xs">
                    Tim kami akan memverifikasi bukti pembayaranmu dalam 1×24 jam.
                </p>
            </div>

            <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={onReset}
                className="w-full py-4 bg-white text-black font-bold rounded-xl hover:bg-zinc-100 transition-all text-sm"
            >
                Kembali ke Toko
            </motion.button>
        </motion.div>
    );
}


export default SuccessScreen;

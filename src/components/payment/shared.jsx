"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, AlertCircle, Lock, Zap, ShieldCheck, Smartphone } from "lucide-react";
import Image from "next/image";

// ─── Helpers ─────────────────────────────────────────────────────────────────
function formatPrice(num) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
    }).format(num);
}

// ─── Step Indicator ───────────────────────────────────────────────────────────
const STEPS = ["Informasi", "Pembayaran", "Bukti Transfer"];

function StepBar({ current }) {
    return (
        <div className="flex items-center gap-0 mb-10 w-full backdrop-blur-sm bg-zinc-900/20 p-4 rounded-2xl border border-zinc-800/40">
            {STEPS.map((s, i) => (
                <div key={s} className="flex items-center flex-1 last:flex-none">
                    <div className="flex flex-col items-center gap-2">
                        <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-500 ${i < current
                                    ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20"
                                    : i === current
                                        ? "bg-blue-600 text-white ring-4 ring-blue-600/20 shadow-lg shadow-blue-600/20"
                                        : "bg-zinc-800 text-zinc-500 border border-zinc-700/50"
                                }`}
                        >
                            {i < current ? <Check className="w-4 h-4 stroke-[3]" /> : i + 1}
                        </div>
                        <span
                            className={`text-[11px] font-bold tracking-wide uppercase transition-colors duration-300 ${i === current
                                    ? "text-blue-400"
                                    : i < current
                                        ? "text-emerald-400"
                                        : "text-zinc-500"
                                }`}
                        >
                            {s}
                        </span>
                    </div>
                    {i < STEPS.length - 1 && (
                        <div
                            className={`flex-1 h-[2px] mx-4 mb-6 transition-all duration-700 rounded-full ${i < current ? "bg-emerald-500 shadow-sm shadow-emerald-500" : "bg-zinc-800"
                                }`}
                        />
                    )}
                </div>
            ))}
        </div>
    );
}

// ─── Shared Input Components ──────────────────────────────────────────────────
function Field({ label, icon: Icon, error, children }) {
    return (
        <div className="space-y-2 w-full">
            <label className="text-xs font-bold uppercase tracking-widest text-zinc-400 flex items-center gap-2">
                {Icon && <Icon className="w-3.5 h-3.5 text-zinc-500" />}
                {label}
            </label>
            <div className="relative">
                {children}
            </div>
            <AnimatePresence mode="wait">
                {error && (
                    <motion.p
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        className="text-red-400 text-xs flex items-center gap-1.5 mt-1 font-medium"
                    >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    );
}

function TInput({ error, ...props }) {
    return (
        <input
            {...props}
            className={`w-full bg-zinc-900/80 backdrop-blur-sm border ${error ? "border-red-500/50 focus:border-red-500" : "border-zinc-800 focus:border-blue-500/80"
                } rounded-xl px-4 py-3.5 text-sm text-white placeholder-zinc-600 transition-all outline-none focus:ring-4 ${error ? "focus:ring-red-500/10" : "focus:ring-blue-500/10"
                }`}
        />
    );
}

// ─── Product Summary Sidebar ──────────────────────────────────────────────────
function ProductSidebar({ product, selectedColor, selectedStorage }) {
    if (!product) {
        return (
            <div className="animate-pulse space-y-5 bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6 max-w-sm mx-auto">
                {/* Skeleton Image Full Width */}
                <div className="w-full h-48 bg-zinc-800 rounded-xl" />
                <div className="space-y-3">
                    <div className="h-3 bg-zinc-800 rounded w-1/4" />
                    <div className="h-5 bg-zinc-800 rounded w-3/4" />
                    <div className="h-4 bg-zinc-800 rounded w-1/2" />
                </div>
                <div className="h-px bg-zinc-800 my-4" />
                <div className="space-y-3">
                    <div className="h-4 bg-zinc-800 rounded w-full" />
                    <div className="h-4 bg-zinc-800 rounded w-full" />
                    <div className="h-6 bg-zinc-800 rounded w-2/3 mt-2" />
                </div>
            </div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="sticky top-8 space-y-4 w-full max-w-sm mx-auto"
        >
            {/* Main Card Container */}
            <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden shadow-2xl backdrop-blur-md">

                {/* 1. TOP SECTION: Gambar Produk Full-Width */}
                <div className="w-full h-52 bg-gradient-to-b from-zinc-800/30 to-zinc-900/90 border-b border-zinc-800/60 flex items-center justify-center p-6 relative group overflow-hidden">
                    {/* Efek Ambient Glow di belakang gambar */}
                    <div className="absolute w-32 h-32 bg-blue-500/10 rounded-full blur-3xl pointer-events-none group-hover:bg-blue-500/20 transition-colors duration-500" />

                    {product.image ? (
                        <Image width={0} height={0} sizes="100vw" unoptimized
                            src={
                                product.image.startsWith("data:")
                                    ? product.image
                                    : `/api/image/${product.image}`
                            }
                            alt={product.title}
                            className="w-full h-full object-contain transform group-hover:scale-105 transition-transform duration-500 ease-out"
                        />
                    ) : (
                        <div className="flex flex-col items-center gap-2">
                            <Smartphone className="w-12 h-12 text-zinc-600" />
                            <span className="text-xs text-zinc-500">No Image Available</span>
                        </div>
                    )}
                </div>

                {/* 2. BODY SECTION: Detail Produk */}
                <div className="p-6 space-y-5">
                    {/* Informasi Utama */}
                    <div className="space-y-1.5">
                        <p className="text-[10px] font-black text-blue-500 uppercase tracking-widest">
                            {product.brand}
                        </p>
                        <h3 className="text-white font-black text-xl leading-tight tracking-tight break-words">
                            {product.title}
                        </h3>

                        {/* Badges Pilihan Variasi */}
                        {(selectedColor || selectedStorage) && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                                {selectedColor && (
                                    <span className="bg-zinc-800/80 text-zinc-300 text-[10px] font-bold px-2.5 py-1 rounded-md border border-zinc-700/40 tracking-wide shadow-sm">
                                        {selectedColor}
                                    </span>
                                )}
                                {selectedStorage && (
                                    <span className="bg-zinc-800/80 text-zinc-300 text-[10px] font-bold px-2.5 py-1 rounded-md border border-zinc-700/40 tracking-wide shadow-sm">
                                        {selectedStorage}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Rincian Harga & Total */}
                    <div className="space-y-3 border-t border-zinc-800/60 pt-4 text-sm">
                        <div className="flex justify-between text-zinc-400 font-medium">
                            <span>Harga</span>
                            <span className="text-zinc-200 font-semibold">
                                {formatPrice(product.price)}
                            </span>
                        </div>
                        <div className="flex justify-between text-zinc-400 font-medium">
                            <span>Pengiriman</span>
                            <span className="text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-0.5 rounded-md text-xs border border-emerald-500/10">
                                Gratis
                            </span>
                        </div>
                        <div className="flex justify-between items-baseline text-xl font-black text-white border-t border-zinc-800/80 pt-4 mt-2">
                            <span className="text-sm font-bold text-zinc-300">Total Pembayaran</span>
                            <span className="text-blue-500 tracking-tight text-2xl">
                                {formatPrice(product.price)}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. FOOTER SECTION: Trust Badges */}
            <div className="grid grid-cols-3 gap-2.5">
                {[
                    { icon: Lock, label: "Aman", color: "text-blue-400 bg-blue-500/5 border-blue-500/10" },
                    { icon: Zap, label: "Cepat", color: "text-amber-400 bg-amber-500/5 border-amber-500/10" },
                    { icon: ShieldCheck, label: "Terjamin", color: "text-emerald-400 bg-emerald-500/5 border-emerald-500/10" },
                ].map((b, idx) => (
                    <div
                        key={idx}
                        className={`bg-zinc-900/40 border rounded-xl py-3 px-2 text-center flex flex-col items-center justify-center gap-1 backdrop-blur-sm shadow-sm transition-all duration-300 hover:border-zinc-700/50 ${b.color}`}
                    >
                        <b.icon className="w-4.5 h-4.5 stroke-[2.5]" />
                        <span className="text-zinc-400 text-[10px] font-bold tracking-wider uppercase">
                            {b.label}
                        </span>
                    </div>
                ))}
            </div>
        </motion.div>
    );
}

export { formatPrice, STEPS, StepBar, Field, TInput, ProductSidebar };

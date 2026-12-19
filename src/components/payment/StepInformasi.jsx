"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { User, Phone, MapPin, ArrowRight } from "lucide-react";
import { StepBar, Field, TInput, ProductSidebar } from "./shared";

// ─── STEP 1: Informasi ────────────────────────────────────────────────────────
function StepInformasi({ data, onChange, onNext }) {
    const [errors, setErrors] = useState({});

    const validate = () => {
        const e = {};
        if (!data.first_name?.trim()) e.first_name = "Nama depan wajib diisi";
        if (!data.user_name?.trim()) e.user_name = "Nama belakang wajib diisi";
        if (!data.no_tlp_or_email?.trim())
            e.no_tlp_or_email = "No. HP atau email wajib diisi";
        if (!data.alamat?.trim()) e.alamat = "Alamat lengkap wajib diisi";
        setErrors(e);
        return Object.keys(e).length === 0;
    };

    const handleNext = () => {
        if (validate()) onNext();
    };

    return (
        <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="space-y-6 w-full"
        >
            <div className="border-b border-zinc-800/60 pb-4">
                <h2 className="text-2xl font-black text-white tracking-tight mb-1.5">
                    Informasi Pengiriman
                </h2>
                <p className="text-zinc-400 text-sm">
                    Isi data diri Anda dengan lengkap untuk memastikan kelancaran pengiriman barang.
                </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Nama Depan" icon={User} error={errors.first_name}>
                    <TInput
                        placeholder="John"
                        value={data.first_name}
                        onChange={(e) => onChange("first_name", e.target.value)}
                        error={errors.first_name}
                    />
                </Field>
                <Field label="Nama Belakang" icon={User} error={errors.user_name}>
                    <TInput
                        placeholder="Doe"
                        value={data.user_name}
                        onChange={(e) => onChange("user_name", e.target.value)}
                        error={errors.user_name}
                    />
                </Field>
            </div>

            <Field label="No. HP atau Email" icon={Phone} error={errors.no_tlp_or_email}>
                <TInput
                    placeholder="08xx atau email@contoh.com"
                    value={data.no_tlp_or_email}
                    onChange={(e) => onChange("no_tlp_or_email", e.target.value)}
                    error={errors.no_tlp_or_email}
                />
            </Field>

            <Field label="Alamat Lengkap" icon={MapPin} error={errors.alamat}>
                <textarea
                    placeholder="Nama jalan, Gedung, No. Rumah, RT/RW, Kecamatan, Kota/Kabupaten, Provinsi, Kode Pos"
                    value={data.alamat}
                    onChange={(e) => onChange("alamat", e.target.value)}
                    rows={4}
                    className={`w-full bg-zinc-900/80 backdrop-blur-sm border ${errors.alamat
                            ? "border-red-500/50 focus:border-red-500"
                            : "border-zinc-800 focus:border-blue-500/80"
                        } rounded-xl px-4 py-3.5 text-sm text-white placeholder-zinc-600 transition-all outline-none resize-none focus:ring-4 ${errors.alamat ? "focus:ring-red-500/10" : "focus:ring-blue-500/10"
                        }`}
                />
            </Field>

            <motion.button
                whileHover={{ scale: 1.01, y: -1 }}
                whileTap={{ scale: 0.99 }}
                onClick={handleNext}
                className="w-full py-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-all text-sm shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 mt-4"
            >
                <span>Lanjut ke Pembayaran</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </motion.button>
        </motion.div>
    );
}

// ─── MAIN LAYOUT WRAPPER ─────────────────────────────────────────────────────
// Wrapper kontainer utama untuk merender kedua kolom (60% Kiri : 40% Kanan)
 export function CheckoutLayout({ currentStep, product, selectedColor, selectedStorage, checkoutData, setCheckoutData, handleNextStep }) {
    return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center py-12 px-4 sm:px-6">
            <div className="w-full max-w-5xl lg:max-w-6xl xl:max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-10 gap-8 lg:gap-12 items-start">

                {/* SISI KIRI: 60% Lebar (6 dari 10 Kolom Grid) */}
                <div className="lg:col-span-6 w-full space-y-6">
                    <StepBar current={currentStep} />

                    <div className="bg-zinc-900/30 border border-zinc-800/60 rounded-2xl p-6 sm:p-8 backdrop-blur-sm shadow-2xl">
                        <AnimatePresence mode="wait">
                            {currentStep === 0 && (
                                <StepInformasi
                                    data={checkoutData}
                                    onChange={(field, val) => setCheckoutData(prev => ({ ...prev, [field]: val }))}
                                    onNext={handleNextStep}
                                />
                            )}
                            {/* Render step lanjutan Anda di sini menggunakan logika yang sama */}
                        </AnimatePresence>
                    </div>
                </div>

                {/* SISI KANAN: 40% Lebar (4 dari 10 Kolom Grid) */}
                <div className="lg:col-span-4 w-full">
                    <ProductSidebar
                        product={product}
                        selectedColor={selectedColor}
                        selectedStorage={selectedStorage}
                    />
                </div>

            </div>
        </div>
    );
}

export { StepInformasi };

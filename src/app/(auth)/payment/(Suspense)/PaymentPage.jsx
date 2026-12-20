"use client";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { StepBar, ProductSidebar } from "@/components/payment/shared";
import { StepInformasi } from "@/components/payment/StepInformasi";
import StepQRIS from "@/components/payment/StepQRIS";
import StepBukti from "@/components/payment/StepBukti";
import SuccessScreen from "@/components/payment/SuccessScreen";

// ─── Main Payment Page ────────────────────────────────────────────────────────
export default function PaymentPage() {
    const params = useSearchParams();
    const router = useRouter();

    const productId = params.get("productId");
    const slug = params.get("slug");
    const selectedColor = params.get("warna") || "";
    const selectedStorage = params.get("storage") || "";
    const variantId = Number(params.get("id_detail_produk")) || null;

    const [step, setStep] = useState(0);
    const [product, setProduct] = useState(null);
    const [kodeTransaksi, setKodeTransaksi] = useState("");

    const [info, setInfo] = useState({
        first_name: "",
        user_name: "",
        no_tlp_or_email: "",
        alamat: "",
    });

    useEffect(() => {
        if (!slug) return;
        fetch(`/api/product/${slug}`)
            .then((r) => r.json())
            .then((data) => {
                if (variantId && Array.isArray(data?.variants)) {
                    const v = data.variants.find((x) => Number(x.id_detail_produk) === variantId);
                    if (v) {
                        setProduct({
                            ...data,
                            id_detail_produk: v.id_detail_produk,
                            price: v.price,
                            stock: v.stok,
                        });
                        return;
                    }
                }
                setProduct(data);
            })
            .catch(console.error);
    }, [slug]);

    const handleChange = (key, val) => setInfo((prev) => ({ ...prev, [key]: val }));

    if (kodeTransaksi) {
        return (
            <div className="min-h-screen bg-[#080808] text-white flex items-center justify-center px-4">
                <div className="w-full max-w-md">
                    <SuccessScreen
                        kodeTransaksi={kodeTransaksi}
                        product={product}
                        onReset={() => router.push("/products")}
                    />
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#080808] text-white">
            {/* Header */}
            <div className="border-b border-zinc-900 px-6 py-4">
                <div className="max-w-5xl mx-auto flex items-center gap-3">
                    <button
                        onClick={() => router.back()}
                        className="p-2 hover:bg-zinc-800 rounded-lg transition-colors text-zinc-400 hover:text-white"
                    >
                        <svg
                            className="w-5 h-5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M15 19l-7-7 7-7"
                            />
                        </svg>
                    </button>
                    <div className="flex items-center gap-2 font-black text-lg">
                        
                        VersePhone
                    </div>
                </div>
            </div>

            <div className="max-w-5xl mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-10">
                {/* Left: Form */}
                <div>
                    <StepBar current={step} />

                    <div className="overflow-hidden">
                        <AnimatePresence mode="wait">
                            {step === 0 && (
                                <StepInformasi
                                    key="info"
                                    data={info}
                                    onChange={handleChange}
                                    onNext={() => setStep(1)}
                                />
                            )}
                            {step === 1 && (
                                <StepQRIS
                                    key="qris"
                                    info={info}
                                    product={product}
                                    onBack={() => setStep(0)}
                                    onNext={() => setStep(2)}
                                />
                            )}
                            {step === 2 && (
                                <StepBukti
                                    key="bukti"
                                    info={info}
                                    product={product}
                                    productId={productId}
                                    idDetailProduk={variantId}
                                    selectedColor={selectedColor}
                                    selectedStorage={selectedStorage}
                                    onBack={() => setStep(1)}
                                    onDone={(kode) => setKodeTransaksi(kode)}
                                />
                            )}
                        </AnimatePresence>
                    </div>
                </div>

                {/* Right: Sidebar */}
                <div className="hidden lg:block border-l border-zinc-900 pl-10">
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

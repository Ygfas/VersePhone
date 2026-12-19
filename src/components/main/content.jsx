'use client'
import React, { useState, useEffect, useMemo } from "react";
import { Carousel, Card } from "@/components/ui/apple-cards-carousel";
import { WobbleCard } from "../ui/wobble-card";
import { MediaModal } from "../ui/media-modal";
import dynamic from "next/dynamic";

const FramerDraggableCarousel = dynamic(() => import("../ui/carousel"), { ssr: false });
import { DiaTextReveal } from "../ui/dia-text-reveal";
import SpotlightCard from "../ui/SpotlightCard";
import Image from "next/image";
import { computeIklanSpans } from "./iklan-spans.mjs";

// --- CardContent tetap sama ---
const CardContent = React.memo(({ title, description, image, source }) => {
    return (
        <div className="bg-[#F5F5F7] dark:bg-neutral-800 p-8 md:p-14 rounded-3xl mb-4">
            <div className="max-w-3xl mx-auto">
                <p className="text-neutral-600 dark:text-neutral-400 text-base md:text-2xl font-sans mb-6">
                    <span className="font-bold text-neutral-700 dark:text-neutral-200">{title}</span>
                    <br />
                </p>
                {image && (
                    <Image
                        src={image}
                        alt={title}
                        width={900}
                        height={500}
                        className="w-full h-auto mx-auto object-cover rounded-xl shadow-sm"
                    />
                )}
                {description}
            </div>
            <div className="font-bold mt-20">
                Sumber
                <h1 className='text-blue-500 '>
                    {source}
                </h1>
            </div>
        </div>
    );
});
CardContent.displayName = "CardContent";

export default function Content() {
    const [artikelList, setArtikelList] = useState([]);

    // STATE BARU UNTUK IKLAN RANDOM
    const [iklanList, setIklanList] = useState([]);

    // 1. Fetch data dari API Artikel
    useEffect(() => {
        fetch('/api/artikel')
            .then((res) => res.json())
            .then((data) => setArtikelList(data))
            .catch((err) => console.error("Error fetching artikel:", err));
    }, []);

    // 2. Fetch data dari API Iklan Random
    useEffect(() => {
        fetch('/api/iklan')
            .then((res) => res.json())
            .then((data) => setIklanList(Array.isArray(data) ? data : []))
            .catch((err) => console.error("Error fetching iklan:", err));
    }, []);

    const cards = useMemo(() => {
        return artikelList.map((item, index) => ({
            category: "Artikel Terbaru",
            title: item.judul,
            description: String(item.konten || "").substring(0, 100) + "...",
            src: item.gambar_artikel,
            source: item.sumber,
            content: (
                <CardContent
                    title={item.judul}
                    description={item.konten}
                    image={item.gambar_artikel}
                    source={item.sumber}
                />
            ),
        })).map((card, index) => (
            <Card key={index} card={card} index={index} />
        ));
    }, [artikelList]);

    // Bentuk bento mengikuti jumlah iklan (lihat iklan-spans.mjs).
    const iklanSpans = useMemo(() => computeIklanSpans(iklanList.length), [iklanList]);

    return (
        <div className="w-[92%] md:w-[95%] mx-auto space-y-8 pt-10">
            {/* Header */}
            <header>
                <div className="flex min-h-45 items-center justify-center pt-10">
                    <DiaTextReveal
                        className="text-5xl font-bold tracking-tight"
                        text="Artikel Terbaru"
                    />
                </div>
            </header>

            {/* Carousel Artikel Dinamis */}
            <section className="w-full">
                {artikelList.length > 0 ? (
                    <Carousel items={cards} />
                ) : (
                    <p className="text-center">Memuat artikel...</p>
                )}
            </section>

            {/* Bagian Bawah tetap sama... */}
            <section className="flex flex-col lg:flex-row gap-6 items-stretch w-full">
                <div className="flex-1 min-w-[350px]"><FramerDraggableCarousel /></div>
                <div className="flex-1 min-w-[350px]">
                    <div className="grid grid-cols-2 gap-4 h-full">
                        <MediaModal videoSrc={'/video/vivo.mp4'} />
                        <MediaModal videoSrc={'/video/samsung.mp4'} />
                        <MediaModal videoSrc={'/video/apple.mp4'} />
                        <MediaModal videoSrc={'/video/xiaomi.mp4'} />
                    </div>
                </div>
            </section>

            {/* Iklan random — jumlah kartu bebas, layout menyesuaikan */}
            {iklanList.length > 0 && (
                <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 w-full">
                    {iklanList.map((iklan, index) => {
                        const span = iklanSpans[index] || 3;
                        const wide = span > 1;
                        const spanClass = span === 2 ? "lg:col-span-2" : span >= 3 ? "lg:col-span-3" : "";
                        const sizeClass = span === 2
                            ? "min-h-[500px] lg:min-h-[300px]"
                            : span >= 3
                                ? "min-h-[250px]"
                                : "min-h-[300px]";

                        return (
                            <SpotlightCard
                                key={iklan.id_iklan}
                                className={`col-span-1 ${spanClass} ${sizeClass} flex flex-col flex-wrap ${wide ? "lg:flex-row items-center" : ""}`}
                                spotlightColor="rgba(0, 229, 255, 0.2)"
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <Image width={0} height={0} sizes="100vw" unoptimized
                                    src={iklan.gambar}
                                    alt={iklan.title}
                                    className={
                                        wide
                                            ? "bg-contain h-[60%] lg:h-full lg:w-[60%] mx-auto object-contain"
                                            : "bg-cover h-[60%] w-full object-contain"
                                    }
                                />
                                <WobbleCard
                                    containerClassName={
                                        wide
                                            ? "h-[40%] lg:h-full lg:w-[40%] bg-black/20"
                                            : "h-[40%] w-full bg-black/20"
                                    }
                                >
                                    <div className={wide ? (span === 2 ? "max-w-xs" : "max-w-sm") : ""}>
                                        <h2 className="text-left text-balance text-base md:text-xl lg:text-4xl font-semibold tracking-[-0.015em] dark:text-white teks-black">
                                            {iklan.title}
                                        </h2>
                                        <p className="mt-4 text-left text-base/5 xl:text-lg dark:text-neutral-200 teks-neutral-800">
                                            {iklan.text}
                                        </p>
                                    </div>
                                </WobbleCard>
                            </SpotlightCard>
                        );
                    })}
                </section>
            )}
        </div>
    );
}

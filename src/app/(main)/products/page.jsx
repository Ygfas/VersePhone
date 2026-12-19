'use client'

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import Image from "next/image"
import { motion, AnimatePresence } from "framer-motion"
import FilterBrandItems from "@/components/ui/filter-items"
import { formatPrice } from "@/lib/products"

export default function Products() {
    const searchParams = useSearchParams();
    const searchQuery = searchParams.get("search") || "";

    const [productList, setProductList] = useState([])
    const [loading, setLoading] = useState(true)
    const [activeBrand, setActiveBrand] = useState("all")
    const [activeCategory, setActiveCategory] = useState("all")

    useEffect(() => {
        async function fetchProducts() {
            try {
                const res = await fetch('/api/product')
                if (res.ok) {
                    const data = await res.json()
                    const formattedData = data.map(item => {
                        // Membuat slug teks murni dari properti jenis
                        const cleanSlug = item.jenis
                            ? item.jenis.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '')
                            : item.nama.toLowerCase().replace(/[^a-z0-9]+/g, '-');

                        return {
                            id: item.id_produk,
                            slug: cleanSlug, // Digunakan untuk URL halaman detail
                            brand: item.nama,
                            title: item.jenis || item.nama,
                            category: item.kategori || "",
                            categorySlug: item.kategori_slug || "",
                            price: parseFloat(item.harga) * 1000000,
                            originalPrice: parseFloat(item.harga) * 1000000,
                            stock: item.stok !== undefined && item.stok !== null ? item.stok : 0,
                            image: item.gambar || "/placeholder.png"
                        }
                    })
                    setProductList(formattedData)
                }
            } catch (err) {
                console.error("Gagal memuat produk:", err)
            } finally {
                setLoading(false)
            }
        }
        fetchProducts()
    }, [])

    const categoryList = useMemo(() => {
        const seen = new Map();
        for (const p of productList) {
            if (p.categorySlug && !seen.has(p.categorySlug)) seen.set(p.categorySlug, p.category || p.categorySlug);
        }
        return [{ slug: "all", nama: "Semua Kategori" }, ...Array.from(seen, ([slug, nama]) => ({ slug, nama }))];
    }, [productList]);

    const filteredProducts = useMemo(() => {
        return productList.filter(product => {
            const cleanSearch = searchQuery.toLowerCase().trim();

            const matchesSearch = cleanSearch
                ? String(product.title).toLowerCase().includes(cleanSearch) ||
                String(product.brand).toLowerCase().includes(cleanSearch)
                : true;

            const matchesBrand = activeBrand === "all"
                ? true
                : product.brand.toLowerCase() === activeBrand.toLowerCase();

            const matchesCategory = activeCategory === "all"
                ? true
                : product.categorySlug === activeCategory;

            return matchesSearch && matchesBrand && matchesCategory;
        });
    }, [productList, searchQuery, activeBrand, activeCategory]);

    if (loading) return <div className="min-h-screen flex items-center justify-center dark:text-white">Memuat Katalog Produk...</div>

    return (
        <div className="relative min-h-screen bg-[#F8FAFC] dark:bg-neutral-950">
            <div className="pb-24 lg:px-20 bg-slate-100/50 dark:bg-neutral-950">
                <FilterBrandItems activeBrand={activeBrand} setActiveBrand={setActiveBrand} />

                <div className="flex flex-wrap gap-2 mx-12 mb-8">
                    {categoryList.map((c) => (
                        <button
                            key={c.slug}
                            onClick={() => setActiveCategory(c.slug)}
                            className={`px-4 py-2 rounded-full text-sm font-semibold border transition-colors ${
                                activeCategory === c.slug
                                    ? "bg-primary text-white border-primary"
                                    : "bg-white dark:bg-neutral-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-primary"
                            }`}
                        >
                            {c.nama}
                        </button>
                    ))}
                </div>

                <motion.div layout className="grid grid-cols-2 xl:grid-cols-3 gap-8 mx-12">
                    <AnimatePresence mode="popLayout">
                        {filteredProducts.map((item) => (
                            <motion.div
                                key={item.id}
                                layout
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.9 }}
                                transition={{ duration: 0.3 }}
                            >
                                <Link href={`/products/${item.slug}`} className="block group outline-none">
                                    <motion.div
                                        whileHover={{ y: -8 }}
                                        transition={{ type: "spring", stiffness: 400, damping: 25 }}
                                        className="relative bg-white dark:bg-neutral-900 border border-slate-200/60 dark:border-white/5 shadow-[0_2px_15px_-3px_rgba(0,0,0,0.07)] rounded-[24px] overflow-hidden cursor-pointer"
                                    >
                                        <figure className="relative w-full bg-slate-50 dark:bg-neutral-800/50 flex justify-center p-8 overflow-hidden">
                                            <div className="flex justify-center transition-transform duration-500 group-hover:scale-[1.06]">
                                                <Image
                                                    src={item.image}
                                                    alt={item.title}
                                                    width={360}
                                                    height={240}
                                                    sizes="(max-width: 768px) 45vw, 30vw"
                                                    className="rounded-lg object-contain lg:max-h-[240px] max-h-36 w-auto drop-shadow-xl"
                                                />
                                            </div>
                                        </figure>

                                        <div className="p-6">
                                            <p className="text-xs text-blue-600 dark:text-blue-400 font-bold uppercase tracking-wider mb-1">
                                                {item.brand}
                                            </p>
                                            <h1 className="text-lg lg:text-2xl font-bold text-slate-800 dark:text-white group-hover:text-blue-600 transition-colors leading-tight">
                                                {item.title}
                                            </h1>
                                            <div className="mt-3">
                                                <p className="text-xl font-bold text-slate-800 dark:text-white">
                                                    {formatPrice(item.price)}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="px-6 pb-5 flex items-center justify-between">
                                            <span className="text-xs text-slate-400">Stok: {item.stock} unit</span>
                                            <span className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950 flex items-center justify-center group-hover:bg-blue-600 transition-colors">
                                                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="text-blue-500 group-hover:text-white transition-colors">
                                                    <path d="M2.5 7h9M7.5 3.5L11 7l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                                </svg>
                                            </span>
                                        </div>
                                    </motion.div>
                                </Link>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                </motion.div>

                {filteredProducts.length === 0 && (
                    <div className="text-center py-24 text-neutral-400 font-medium">
                        Tidak ada produk yang cocok dengan filter saat ini
                    </div>
                )}
            </div>
        </div>
    )
}
import { NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET(request, { params }) {
  try {
    const { slug } = await params;
    const idFallback = /^\d+$/.test(String(slug || "")) ? Number(slug) : -1;

    // Query perbaiki: fetch spesifikasi dari DB dengan join detail_produk.
    // Tambahkan fallback pencarian ke kolom p.nama jika p.jenis tidak cocok,
    // plus fallback id_produk untuk item wishlist lama yang tidak punya slug.
    const [rows] = await pool.query(
      `SELECT p.id_produk, p.nama, p.jenis, p.deskripsi, d.*,
         d.\`main camera\` AS main_camera, d.\`selfie camera\` AS selfie_camera
       FROM produk p
       LEFT JOIN detail_produk d ON p.id_produk = d.id_produk
       WHERE LOWER(REGEXP_REPLACE(TRIM(p.jenis), '[^a-zA-Z0-9]+', '-')) = ?
          OR LOWER(REGEXP_REPLACE(TRIM(p.nama), '[^a-zA-Z0-9]+', '-')) = ?
          OR p.id_produk = ?`,
       [slug, slug, idFallback]
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "Produk tidak ditemukan" },
        { status: 404 }
      );
    }

    const data = rows[0];

    const product = {
      id: data.id_produk,
      // Dipakai tombol "Masuk keranjang" (cart_item.id_detail_produk).
      id_detail_produk: data.id_detail_produk,
      title: data.jenis || data.nama,
      brand: data.nama,
      deskripsi: data.deskripsi || '',
      price: data.harga !== undefined && data.harga !== null ? parseFloat(data.harga) * 1000000 : 0,
      originalPrice: data.harga !== undefined && data.harga !== null ? parseFloat(data.harga) * 1000000 : 0,
      stock: data.stok !== undefined && data.stok !== null ? parseInt(data.stok, 10) : 0,
      image: data.id_produk ? `/api/product/image/${data.id_produk}` : '/placeholder.png',
      colors: data.warna
        ? data.warna.replace(/^warna\s*/i, "").split(",").map((c) => c.trim()).filter(Boolean)
        : [],
      storage: data.ROM ? [data.ROM] : [],
      specs: {
        ...(data.jenis && { "Model/Jenis": data.jenis }),
        ...(data.RAM && { RAM: `${data.RAM} GB` }),
        ...(data.ROM && { "Internal Storage (ROM)": data.ROM }),
        ...(data.SOC && { "Processor (SoC)": data.SOC }),
        ...(data.jaringan && { Jaringan: data.jaringan }),
        ...(data.warna && { "Pilihan Warna": data.warna }),
        ...(data.main_camera && { "Kamera Belakang": data.main_camera }),
        ...(data.selfie_camera && { "Kamera Depan": data.selfie_camera }),
        ...(!data.main_camera && data.kamera_utama && { "Kamera Belakang": data.kamera_utama }),
        ...(!data.selfie_camera && data.kamera_depan && { "Kamera Depan": data.kamera_depan }),
        ...(data.battery && { "Kapasitas Baterai": data.battery }),
        ...(data.charging && { "Daya Charging": data.charging }),
        ...(data.os && { "Sistem Operasi": data.os }),
      },
    };

    return NextResponse.json(product, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil detail", details: error.message },
      { status: 500 }
    );
  }
}

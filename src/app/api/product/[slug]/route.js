import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { kolomDetailProduk } from "@/lib/products-query";

function bersih(nilai) {
  const teks = String(nilai ?? "").trim();
  return teks && teks !== "-" ? teks : "";
}

export async function GET(request, { params }) {
  try {
    const { slug } = await params;
    const idFallback = /^\d+$/.test(String(slug || "")) ? Number(slug) : -1;

    // Satu produk bisa punya beberapa baris detail_produk (varian RAM/ROM dengan
    // harga & stok masing-masing). Harga termurah jadi default.
    const [rows] = await pool.query(
      `SELECT p.id_produk, p.nama, p.jenis, p.deskripsi, p.id_kategori,
              CRC32(p.gambar) AS gambar_ver,
              k.nama AS kategori, k.slug AS kategori_slug,
              ${kolomDetailProduk()}
       FROM produk p
       LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
       LEFT JOIN detail_produk d ON p.id_produk = d.id_produk
       WHERE TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE(TRIM(p.jenis), '[^a-zA-Z0-9]+', '-'))) = ?
          OR TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE(TRIM(p.nama), '[^a-zA-Z0-9]+', '-'))) = ?
          OR p.id_produk = ?
       ORDER BY (d.stok > 0) DESC, d.harga ASC, d.id_detail_produk ASC`,
      [slug, slug, idFallback]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });
    }

    const data = rows[0];
    const variants = rows
      .filter((r) => r.id_detail_produk != null)
      .map((r) => ({
        id_detail_produk: r.id_detail_produk,
        RAM: r.RAM,
        ROM: r.ROM,
        harga: r.harga,
        price: r.harga !== undefined && r.harga !== null ? Math.round(parseFloat(r.harga) * 1000000) : 0,
        stok: r.stok !== undefined && r.stok !== null ? parseInt(r.stok, 10) : 0,
      }));
    const romList = [...new Set(rows.map((r) => bersih(r.ROM)).filter(Boolean))];

    const product = {
      id: data.id_produk,
      // Dipakai tombol "Masuk keranjang" (cart_item.id_detail_produk).
      id_detail_produk: data.id_detail_produk,
      title: data.jenis || data.nama,
      brand: data.nama,
      kategori: data.kategori || null,
      kategori_slug: data.kategori_slug || null,
      deskripsi: data.deskripsi || "",
      price: data.harga !== undefined && data.harga !== null ? parseFloat(data.harga) * 1000000 : 0,
      originalPrice: data.harga !== undefined && data.harga !== null ? parseFloat(data.harga) * 1000000 : 0,
      stock: data.stok !== undefined && data.stok !== null ? parseInt(data.stok, 10) : 0,
      image: data.id_produk
        ? `/api/product/image/${data.id_produk}${data.gambar_ver ? `?v=${data.gambar_ver}` : ""}`
        : "/placeholder.png",
      colors: bersih(data.warna)
        ? bersih(data.warna).replace(/^warna\s*/i, "").split(",").map((c) => c.trim()).filter((c) => c && c !== "-")
        : [],
      storage: romList.map((r) => r),
      specs: {
        ...(bersih(data.jenis) && { "Model/Jenis": bersih(data.jenis) }),
        ...(data.kategori && { Kategori: data.kategori }),
        ...(bersih(data.RAM) && { RAM: `${bersih(data.RAM)} GB` }),
        ...(bersih(data.ROM) && { "Internal Storage (ROM)": bersih(data.ROM) }),
        ...(bersih(data.SOC) && { "Processor (SoC)": bersih(data.SOC) }),
        ...(bersih(data.jaringan) && { Jaringan: bersih(data.jaringan) }),
        ...(bersih(data.warna) && { "Pilihan Warna": bersih(data.warna) }),
        ...(bersih(data.main_camera) && { "Kamera Belakang": bersih(data.main_camera) }),
        ...(bersih(data.selfie_camera) && { "Kamera Depan": bersih(data.selfie_camera) }),
        ...(bersih(data.battery) && { "Kapasitas Baterai": bersih(data.battery) }),
        ...(bersih(data.charging) && { "Daya Charging": bersih(data.charging) }),
        ...(bersih(data.os) && { "Sistem Operasi": bersih(data.os) }),
      },
      variants,
    };

    return NextResponse.json(product, { status: 200 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Gagal mengambil detail" }, { status: 500 });
  }
}

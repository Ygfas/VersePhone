// Query produk publik yang dipakai bareng route list/search/detail, supaya
// kolom detail (termasuk nama kolom ber-spasi) dan pemetaan gambar konsisten.

export function kolomDetailProduk(alias = "d") {
  return `${alias}.*, ${alias}.\`main camera\` AS main_camera, ${alias}.\`selfie camera\` AS selfie_camera`;
}

export const PRODUK_LIST_SQL = `
  SELECT p.id_produk, p.nama, p.jenis, p.id_kategori,
    CRC32(p.gambar) AS gambar_ver,
    k.nama AS kategori, k.slug AS kategori_slug,
    ${kolomDetailProduk()},
    (SELECT COUNT(*) FROM review_produk rv WHERE rv.id_produk = p.id_produk) AS review_count,
    (SELECT ROUND(AVG(rv.rating), 1) FROM review_produk rv WHERE rv.id_produk = p.id_produk) AS rating_average
  FROM produk p
  LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
  LEFT JOIN (
    SELECT d2.*, ROW_NUMBER() OVER (
      PARTITION BY d2.id_produk ORDER BY (d2.stok > 0) DESC, d2.harga ASC, d2.id_detail_produk ASC
    ) AS rn
    FROM detail_produk d2
  ) d ON d.id_produk = p.id_produk AND d.rn = 1
`;

export const PRODUK_SEARCH_SQL = `
  SELECT p.id_produk, p.nama, p.jenis, p.id_kategori,
    CRC32(p.gambar) AS gambar_ver,
    k.nama AS kategori, k.slug AS kategori_slug,
    ${kolomDetailProduk()}
  FROM produk p
  LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
  LEFT JOIN (
    SELECT d2.*, ROW_NUMBER() OVER (
      PARTITION BY d2.id_produk ORDER BY (d2.stok > 0) DESC, d2.harga ASC, d2.id_detail_produk ASC
    ) AS rn
    FROM detail_produk d2
  ) d ON d.id_produk = p.id_produk AND d.rn = 1
`;

export function gambarProdukUrl(id_produk, versi) {
  if (!id_produk) return null;
  return versi ? `/api/product/image/${id_produk}?v=${versi}` : `/api/product/image/${id_produk}`;
}

// List publik: ganti kolom gambar jadi URL endpoint gambar, bukan base64.
export function petakanGambarProduk(rows) {
  return rows.map((item) => {
    const { rn: _rn, gambar_ver: gambarVer, ...rest } = item;
    return { ...rest, gambar: gambarProdukUrl(item.id_produk, gambarVer) };
  });
}

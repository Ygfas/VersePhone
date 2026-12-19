// Query produk publik yang dipakai bareng route list/search/detail, supaya
// kolom detail (termasuk nama kolom ber-spasi) dan pemetaan gambar konsisten.

export function kolomDetailProduk(alias = "d") {
  return `${alias}.*, ${alias}.\`main camera\` AS main_camera, ${alias}.\`selfie camera\` AS selfie_camera`;
}

export const PRODUK_LIST_SQL = `
  SELECT p.id_produk, p.nama, p.jenis, ${kolomDetailProduk()},
    (SELECT COUNT(*) FROM review_produk rv WHERE rv.id_produk = p.id_produk) AS review_count,
    (SELECT ROUND(AVG(rv.rating), 1) FROM review_produk rv WHERE rv.id_produk = p.id_produk) AS rating_average
  FROM produk p
  LEFT JOIN detail_produk d ON d.id_detail_produk = (
    SELECT d2.id_detail_produk FROM detail_produk d2
     WHERE d2.id_produk = p.id_produk
     ORDER BY d2.harga ASC LIMIT 1
  )
`;

export const PRODUK_SEARCH_SQL = `
  SELECT p.id_produk, p.nama, p.jenis, ${kolomDetailProduk()}
  FROM produk p
  LEFT JOIN detail_produk d ON p.id_produk = d.id_produk
`;

export function gambarProdukUrl(id_produk) {
  return id_produk ? `/api/product/image/${id_produk}` : null;
}

// List publik: ganti kolom gambar jadi URL endpoint gambar, bukan base64.
export function petakanGambarProduk(rows) {
  return rows.map((item) => ({ ...item, gambar: gambarProdukUrl(item.id_produk) }));
}

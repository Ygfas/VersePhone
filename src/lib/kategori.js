// Helper murni kategori produk (bisa diuji tanpa DB).
const MAKS_NAMA = 50;
const MAKS_DESKRIPSI = 255;

export function slugifyKategori(nama) {
  return String(nama || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function validasiKategoriInput(input = {}) {
  const nama = String(input?.nama ?? "").replace(/\s+/g, " ").trim();
  const deskripsiMentah = String(input?.deskripsi ?? "").trim().slice(0, MAKS_DESKRIPSI);
  const errors = {};
  if (nama.length < 2) errors.nama = "Nama kategori minimal 2 karakter.";
  else if (nama.length > MAKS_NAMA) errors.nama = `Nama kategori maksimal ${MAKS_NAMA} karakter.`;
  else if (!slugifyKategori(nama)) errors.nama = "Nama kategori tidak valid.";
  return {
    errors,
    data: { nama, slug: slugifyKategori(nama), deskripsi: deskripsiMentah || null },
  };
}

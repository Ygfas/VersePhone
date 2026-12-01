-- Jalankan SEKALI di MySQL (phpMyAdmin / HeidiSQL / mysql CLI).
-- Hanya diperlukan kalau upload bukti pembayaran gagal dengan pesan
-- "Data too long for column 'bukti_pembayaran'".
--
-- Tidak ada data yang dihapus. Tipe kolom hanya diperbesar agar bisa
-- menampung foto bukti transfer (JPG/PNG) dari HP.

ALTER TABLE pembayaran
  MODIFY COLUMN bukti_pembayaran LONGBLOB NULL;

-- Cek hasilnya (harus LONGBLOB):
SHOW COLUMNS FROM pembayaran LIKE 'bukti_pembayaran';

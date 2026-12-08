// Validasi voucher dipakai bersama oleh endpoint publik (checkout) dan
// /api/payment supaya diskon yang disimpan selalu dihitung ulang di server.

export function normalizeKode(kode) {
  return String(kode || "").trim().toUpperCase().slice(0, 30);
}

function ymd(value) {
  if (!value) return "";
  if (value instanceof Date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(value);
  }
  return String(value).slice(0, 10);
}

export function todayJakarta() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

export function hitungDiskon(voucher, subtotal) {
  const base = Math.max(0, Math.round(Number(subtotal) || 0));
  if (!base || !voucher) return 0;
  let diskon =
    voucher.tipe === "persen"
      ? Math.round((base * Number(voucher.nilai || 0)) / 100)
      : Math.round(Number(voucher.nilai || 0));
  const maks = voucher.maks_diskon == null ? null : Number(voucher.maks_diskon);
  if (voucher.tipe === "persen" && maks != null && maks > 0) diskon = Math.min(diskon, maks);
  return Math.max(0, Math.min(diskon, base));
}

export async function validateVoucher(executor, { kode, subtotal, lock = false }) {
  const clean = normalizeKode(kode);
  if (!clean) return { ok: false, error: "Masukkan kode voucher." };

  const [rows] = await executor.query(
    `SELECT id_voucher, kode, tipe, nilai, min_belanja, maks_diskon, mulai, berakhir,
            kuota, terpakai, aktif
       FROM voucher WHERE kode = ? LIMIT 1${lock ? " FOR UPDATE" : ""}`,
    [clean]
  );
  const voucher = rows[0];
  if (!voucher || !Number(voucher.aktif)) {
    return { ok: false, error: "Kode voucher tidak ditemukan atau sudah tidak aktif." };
  }

  const today = todayJakarta();
  if (ymd(voucher.mulai) > today) {
    return { ok: false, error: "Voucher belum bisa dipakai." };
  }
  if (ymd(voucher.berakhir) < today) {
    return { ok: false, error: "Voucher sudah kedaluwarsa." };
  }
  if (voucher.kuota != null && Number(voucher.terpakai) >= Number(voucher.kuota)) {
    return { ok: false, error: "Kuota voucher sudah habis." };
  }

  const base = Math.max(0, Math.round(Number(subtotal) || 0));
  if (base < Number(voucher.min_belanja || 0)) {
    const min = Number(voucher.min_belanja || 0).toLocaleString("id-ID");
    return { ok: false, error: `Minimal belanja Rp ${min} untuk memakai voucher ini.` };
  }

  const diskon = hitungDiskon(voucher, base);
  if (diskon <= 0) {
    return { ok: false, error: "Voucher tidak menghasilkan potongan untuk pesanan ini." };
  }

  return { ok: true, voucher, diskon };
}

export function statusVoucher(v) {
  if (!Number(v.aktif)) return "nonaktif";
  const today = todayJakarta();
  if (ymd(v.mulai) > today) return "belum_mulai";
  if (ymd(v.berakhir) < today) return "kedaluwarsa";
  if (v.kuota != null && Number(v.terpakai) >= Number(v.kuota)) return "habis";
  return "aktif";
}

export function serializeVoucher(v) {
  return {
    ...v,
    nilai: Number(v.nilai),
    min_belanja: Number(v.min_belanja),
    maks_diskon: v.maks_diskon == null ? null : Number(v.maks_diskon),
    kuota: v.kuota == null ? null : Number(v.kuota),
    terpakai: Number(v.terpakai),
    aktif: Boolean(Number(v.aktif)),
    mulai: ymd(v.mulai),
    berakhir: ymd(v.berakhir),
    status: statusVoucher(v),
  };
}

export function validasiVoucherInput(body, existing = null) {
  const kode = normalizeKode(body.kode ?? existing?.kode);
  if (!/^[A-Z0-9_-]{3,30}$/.test(kode)) {
    return { error: "Kode 3-30 karakter, hanya huruf, angka, - dan _." };
  }
  const tipe = String(body.tipe ?? existing?.tipe ?? "nominal").toLowerCase();
  if (!["nominal", "persen"].includes(tipe)) {
    return { error: "Tipe voucher tidak valid." };
  }
  const nilai = Number(body.nilai ?? existing?.nilai);
  if (!Number.isFinite(nilai) || nilai <= 0) {
    return { error: "Nilai diskon harus lebih besar dari 0." };
  }
  if (tipe === "persen" && nilai > 100) {
    return { error: "Diskon persen maksimal 100." };
  }
  const minBelanja = Number(body.min_belanja ?? existing?.min_belanja ?? 0);
  if (!Number.isFinite(minBelanja) || minBelanja < 0) {
    return { error: "Minimal belanja tidak valid." };
  }
  const maksDiskonRaw = body.maks_diskon ?? existing?.maks_diskon;
  const maksDiskon =
    maksDiskonRaw === null || maksDiskonRaw === "" || maksDiskonRaw === undefined
      ? null
      : Number(maksDiskonRaw);
  if (maksDiskon != null && (!Number.isFinite(maksDiskon) || maksDiskon <= 0)) {
    return { error: "Maksimal diskon tidak valid." };
  }
  const mulai = ymd(body.mulai ?? existing?.mulai);
  const berakhir = ymd(body.berakhir ?? existing?.berakhir);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mulai) || !/^\d{4}-\d{2}-\d{2}$/.test(berakhir)) {
    return { error: "Tanggal mulai dan berakhir wajib diisi." };
  }
  if (berakhir < mulai) {
    return { error: "Tanggal berakhir tidak boleh sebelum tanggal mulai." };
  }
  const kuotaRaw = body.kuota ?? existing?.kuota;
  const kuota =
    kuotaRaw === null || kuotaRaw === "" || kuotaRaw === undefined ? null : Number(kuotaRaw);
  if (kuota != null && (!Number.isInteger(kuota) || kuota < 1)) {
    return { error: "Kuota minimal 1, atau kosongkan untuk tanpa batas." };
  }
  const aktif =
    body.aktif === undefined
      ? existing
        ? Boolean(Number(existing.aktif))
        : true
      : Boolean(body.aktif);

  return { data: { kode, tipe, nilai, minBelanja, maksDiskon, mulai, berakhir, kuota, aktif } };
}

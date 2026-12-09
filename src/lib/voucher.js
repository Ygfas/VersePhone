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

export function hitungDiskon(voucher, subtotal, ongkir = 0) {
  if (!voucher) return 0;
  const maks = voucher.maks_diskon == null ? null : Number(voucher.maks_diskon);

  // Gratis ongkir: potongan = biaya kirim pesanan (dibatasi maks_diskon).
  if (voucher.tipe === "ongkir") {
    const ong = Math.max(0, Math.round(Number(ongkir) || 0));
    if (!ong) return 0;
    return maks != null && maks > 0 ? Math.min(ong, Math.round(maks)) : ong;
  }

  const base = Math.max(0, Math.round(Number(subtotal) || 0));
  if (!base) return 0;
  let diskon =
    voucher.tipe === "persen"
      ? Math.round((base * Number(voucher.nilai || 0)) / 100)
      : Math.round(Number(voucher.nilai || 0));
  if (voucher.tipe === "persen" && maks != null && maks > 0) diskon = Math.min(diskon, maks);
  return Math.max(0, Math.min(diskon, base));
}

// Jumlah pemakaian voucher harian oleh satu pelanggan pada tanggal tertentu.
export async function countKlaimHariIni(executor, { id_voucher, id_user }) {
  if (!id_voucher || !id_user) return 0;
  const [rows] = await executor.query(
    `SELECT COUNT(*) AS n FROM voucher_klaim WHERE id_voucher = ? AND id_user = ? AND tanggal = ?`,
    [id_voucher, id_user, todayJakarta()]
  );
  return Number(rows[0]?.n || 0);
}

export async function validateVoucher(executor, { kode, subtotal, ongkir = 0, id_user = null, lock = false }) {
  const clean = normalizeKode(kode);
  if (!clean) return { ok: false, error: "Masukkan kode voucher." };

  const [rows] = await executor.query(
    `SELECT id_voucher, kode, tipe, nilai, min_belanja, maks_diskon, mulai, berakhir,
            kuota, terpakai, aktif, reset_harian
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

  const resetHarian = Boolean(Number(voucher.reset_harian));
  if (!resetHarian && voucher.kuota != null && Number(voucher.terpakai) >= Number(voucher.kuota)) {
    return { ok: false, error: "Kuota voucher sudah habis." };
  }

  const base = Math.max(0, Math.round(Number(subtotal) || 0));
  if (base < Number(voucher.min_belanja || 0)) {
    const min = Number(voucher.min_belanja || 0).toLocaleString("id-ID");
    return { ok: false, error: `Minimal belanja Rp ${min} untuk memakai voucher ini.` };
  }

  // Voucher harian: batasnya per pelanggan per hari, bukan kuota total.
  if (resetHarian) {
    if (!id_user) {
      return { ok: false, error: "Masuk ke akun dulu untuk memakai voucher harian ini." };
    }
    const dipakai = await countKlaimHariIni(executor, { id_voucher: voucher.id_voucher, id_user });
    const batas = voucher.kuota != null && Number(voucher.kuota) > 0 ? Number(voucher.kuota) : 1;
    if (dipakai >= batas) {
      return { ok: false, error: "Voucher ini sudah dipakai hari ini. Bisa dipakai lagi besok." };
    }
  }

  if (voucher.tipe === "ongkir" && !Math.round(Number(ongkir) || 0)) {
    return { ok: false, error: "Voucher gratis ongkir hanya untuk pesanan dengan biaya kirim." };
  }

  const diskon = hitungDiskon(voucher, base, ongkir);
  if (diskon <= 0) {
    return { ok: false, error: "Voucher tidak menghasilkan potongan untuk pesanan ini." };
  }

  return { ok: true, voucher, diskon };
}

// Catat pemakaian voucher harian (dipanggil di dalam transaksi order).
export async function recordVoucherClaim(executor, { id_voucher, id_user, id_transaksi = null }) {
  if (!id_voucher || !id_user) return;
  await executor.query(
    `INSERT IGNORE INTO voucher_klaim (id_voucher, id_user, tanggal, id_transaksi, created_at)
     VALUES (?, ?, ?, ?, NOW())`,
    [id_voucher, id_user, todayJakarta(), id_transaksi]
  );
}

export function statusVoucher(v) {
  if (!Number(v.aktif)) return "nonaktif";
  const today = todayJakarta();
  if (ymd(v.mulai) > today) return "belum_mulai";
  if (ymd(v.berakhir) < today) return "kedaluwarsa";
  if (!Number(v.reset_harian) && v.kuota != null && Number(v.terpakai) >= Number(v.kuota)) {
    return "habis";
  }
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
    reset_harian: Boolean(Number(v.reset_harian)),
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
  if (!["nominal", "persen", "ongkir"].includes(tipe)) {
    return { error: "Tipe voucher tidak valid." };
  }
  const nilai = tipe === "ongkir" ? 0 : Number(body.nilai ?? existing?.nilai);
  if (tipe !== "ongkir" && (!Number.isFinite(nilai) || nilai <= 0)) {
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
  const resetHarian =
    body.reset_harian === undefined
      ? existing
        ? Boolean(Number(existing.reset_harian))
        : tipe === "ongkir"
      : Boolean(body.reset_harian);
  const aktif =
    body.aktif === undefined
      ? existing
        ? Boolean(Number(existing.aktif))
        : true
      : Boolean(body.aktif);

  return { data: { kode, tipe, nilai, minBelanja, maksDiskon, mulai, berakhir, kuota, resetHarian, aktif } };
}

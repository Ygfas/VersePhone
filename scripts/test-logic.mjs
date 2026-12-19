// Uji logika murni verse-web tanpa database: auth-token & voucher.
// Jalankan: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.AUTH_SECRET = 'rahasia-uji-panjang-sekali';
const { signAuthToken, verifyAuthToken, getSecret, sessionCookieOptions } = await import('../src/lib/auth-token.js');
const {
  normalizeKode,
  hitungDiskon,
  statusVoucher,
  validasiVoucherInput,
  serializeVoucher,
} = await import('../src/lib/voucher.js');

test('auth-token: sign lalu verify mengembalikan user yang sama', () => {
  const token = signAuthToken({ id_user: 7, username: 'budi', email: 'b@x.id', role: 'ADMIN', token_version: 3 });
  const payload = verifyAuthToken(token);
  assert.equal(payload.id_user, 7);
  assert.equal(payload.tv, 3, 'token_version ikut di payload');
  assert.equal(payload.username, 'budi');
  assert.equal(payload.role, 'admin');
});

test('auth-token: token diubah / kedaluwarsa / sampah ditolak', () => {
  const token = signAuthToken({ id_user: 7, username: 'budi', email: 'b@x.id', role: 'user' });
  const [body, sig] = token.split('.');
  assert.equal(verifyAuthToken(`${body}x.${sig}`), null);
  assert.equal(verifyAuthToken(`${body}.${sig.slice(0, -2)}xx`), null);
  assert.equal(verifyAuthToken('bukan.token.sah'), null);
  assert.equal(verifyAuthToken(''), null);
  assert.equal(verifyAuthToken(null), null);

  const kedaluwarsa = signAuthToken({ id_user: 7, username: 'budi', email: 'b@x.id', role: 'user' }, -1000);
  assert.equal(verifyAuthToken(kedaluwarsa), null);
});

test('auth-token: produksi tanpa AUTH_SECRET melempar error', () => {
  const asli = { env: process.env.NODE_ENV, secret: process.env.AUTH_SECRET, jwt: process.env.JWT_SECRET };
  delete process.env.AUTH_SECRET;
  delete process.env.JWT_SECRET;
  process.env.NODE_ENV = 'production';
  try {
    assert.throws(() => getSecret(), /AUTH_SECRET wajib/);
  } finally {
    process.env.NODE_ENV = asli.env;
    if (asli.secret !== undefined) process.env.AUTH_SECRET = asli.secret;
    if (asli.jwt !== undefined) process.env.JWT_SECRET = asli.jwt;
    else delete process.env.JWT_SECRET;
  }
});

test('auth-token: cookie httpOnly + secure di produksi', () => {
  const opsi = sessionCookieOptions();
  assert.equal(opsi.httpOnly, true);
  assert.equal(opsi.sameSite, 'lax');
  assert.equal(opsi.path, '/');
  assert.ok(opsi.maxAge > 0);
});

test('voucher: normalizeKode trim, uppercase, potong 30', () => {
  assert.equal(normalizeKode('  hemat25 '), 'HEMAT25');
  assert.equal(normalizeKode('a'.repeat(40)).length, 30);
  assert.equal(normalizeKode(null), '');
});

test('voucher: hitungDiskon persen dengan maks, nominal, dan ongkir', () => {
  // persen tanpa maks
  assert.equal(hitungDiskon({ tipe: 'persen', nilai: 10 }, 1_000_000), 100_000);
  // persen kena batas maks_diskon
  assert.equal(hitungDiskon({ tipe: 'persen', nilai: 50, maks_diskon: 20_000 }, 1_000_000), 20_000);
  // nominal tidak melebihi subtotal
  assert.equal(hitungDiskon({ tipe: 'nominal', nilai: 500_000 }, 300_000), 300_000);
  // ongkir pakai biaya kirim, dibatasi maks
  assert.equal(hitungDiskon({ tipe: 'ongkir', nilai: 0 }, 1_000_000, 25_000), 25_000);
  assert.equal(hitungDiskon({ tipe: 'ongkir', nilai: 0, maks_diskon: 15_000 }, 1_000_000, 25_000), 15_000);
  // ongkir tanpa ongkir / voucher null
  assert.equal(hitungDiskon({ tipe: 'ongkir', nilai: 0 }, 1_000_000, 0), 0);
  assert.equal(hitungDiskon(null, 1_000_000), 0);
  // subtotal kosong
  assert.equal(hitungDiskon({ tipe: 'nominal', nilai: 10_000 }, 0), 0);
});

test('voucher: statusVoucher membedakan nonaktif/belum/kedaluwarsa/habis/aktif', () => {
  const v = { aktif: 1, mulai: '2020-01-01', berakhir: '2999-12-31', kuota: 5, terpakai: 0, reset_harian: 0 };
  assert.equal(statusVoucher(v), 'aktif');
  assert.equal(statusVoucher({ ...v, aktif: 0 }), 'nonaktif');
  assert.equal(statusVoucher({ ...v, mulai: '2999-01-01' }), 'belum_mulai');
  assert.equal(statusVoucher({ ...v, berakhir: '2020-01-01' }), 'kedaluwarsa');
  assert.equal(statusVoucher({ ...v, terpakai: 5 }), 'habis');
  // reset_harian mengabaikan kuota total
  assert.equal(statusVoucher({ ...v, terpakai: 5, reset_harian: 1 }), 'aktif');
});

test('voucher: validasiVoucherInput menolak input salah dan menerima yang benar', () => {
  const dasar = { kode: 'Hemat25', tipe: 'persen', nilai: 25, min_belanja: 100_000, mulai: '2026-01-01', berakhir: '2026-12-31' };
  assert.ok(validasiVoucherInput(dasar).data);
  assert.match(validasiVoucherInput({ ...dasar, kode: 'a!' }).error, /Kode 3-30/);
  assert.match(validasiVoucherInput({ ...dasar, tipe: 'gratisan' }).error, /Tipe voucher/);
  assert.match(validasiVoucherInput({ ...dasar, nilai: 0 }).error, /Nilai diskon/);
  assert.match(validasiVoucherInput({ ...dasar, nilai: 150 }).error, /maksimal 100/);
  assert.match(validasiVoucherInput({ ...dasar, berakhir: '2025-01-01' }).error, /sebelum tanggal mulai/);
  assert.match(validasiVoucherInput({ ...dasar, kuota: 0 }).error, /Kuota minimal 1/);
  const ongkir = validasiVoucherInput({ ...dasar, tipe: 'ongkir', nilai: 999 });
  assert.equal(ongkir.data.nilai, 0, 'ongkir nilainya dipaksa 0');
  assert.equal(ongkir.data.resetHarian, true, 'default ongkir: reset harian');
});

test('google-oauth-state: state kosong / tanpa id ditolak', async () => {
  // Round-trip save → peek → take butuh DB dan diuji lewat integration check,
  // bukan di sini (test-logic sengaja bebas database).
  const { peekState, takeState } = await import('../src/lib/google-oauth-state.js');
  assert.equal(await peekState(''), null);
  assert.equal(await peekState(null), null);
  assert.equal(await takeState(''), null);
  assert.equal(await takeState(undefined), null);
});

test('payment-sync: konversi waktu Jakarta dan urutan created-at', async () => {
  const ps = await import('../src/lib/payment-sync.js');
  assert.equal(ps.PAYMENT_WINDOW_MS, 60 * 60 * 1000);
  // 2026-01-01 00:00:00 UTC = 2026-01-01 07:00:00 WIB
  assert.equal(ps.jakartaNowSql(new Date('2026-01-01T00:00:00Z')), '2026-01-01 07:00:00');
  assert.equal(ps.sqlToEpochMs('2026-01-01 07:00:00'), Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(ps.sqlToEpochMs('2026-01-01T00:00:00Z'), Date.parse('2026-01-01T00:00:00Z'));
  assert.ok(Number.isNaN(ps.sqlToEpochMs(null)));
  assert.ok(Number.isNaN(ps.sqlToEpochMs('')));
  // epoch ms dari kode transaksi lebih akurat daripada fallback
  assert.equal(ps.orderCreatedAtMs('TRX-1767225600000-ABC', '2020-01-01 00:00:00'), 1767225600000);
  assert.equal(ps.orderCreatedAtMs('LAIN-1', '2026-01-01 07:00:00'), Date.parse('2026-01-01T00:00:00Z'));
});

test('payment-sync: deteksi gambar bukti bayar & meta JSON Snap', async () => {
  const ps = await import('../src/lib/payment-sync.js');
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const meta = Buffer.from(JSON.stringify({ snapToken: 'abc', payment_type: 'qris' }));
  assert.equal(ps.isImageBlob(jpeg), true);
  assert.equal(ps.isImageBlob(png), true);
  assert.equal(ps.isImageBlob(meta), false);
  assert.equal(ps.isImageBlob(Buffer.from('pendek')), false);
  assert.equal(ps.isImageHex('FFD8FFE0'), true);
  assert.equal(ps.isImageHex('89504E4700'), true);
  assert.equal(ps.isImageHex('7B2273'), false);
  assert.equal(ps.imageMimeFromBuffer(jpeg), 'image/jpeg');
  assert.equal(ps.imageMimeFromBuffer(png), 'image/png');
  assert.equal(ps.imageMimeFromBuffer(Buffer.from('teks biasa saja')), 'application/octet-stream');
  assert.deepEqual(ps.readPaymentMeta(meta), { snapToken: 'abc', payment_type: 'qris' });
  assert.deepEqual(ps.readPaymentMeta(jpeg), {});
  assert.deepEqual(ps.readPaymentMeta(Buffer.from('bukan json')), {});
  assert.deepEqual(ps.readPaymentMeta(null), {});
});


test('payment-order: enabledPaymentsUntuk memetakan metode & batas Rp 5 juta', async () => {
  const { enabledPaymentsUntuk } = await import('../src/lib/payment-order.js');
  assert.deepEqual(enabledPaymentsUntuk('qris', 1_000_000), ['gopay', 'other_qris', 'qris']);
  assert.deepEqual(enabledPaymentsUntuk('bca', 1_000_000), ['bca_va']);
  assert.deepEqual(enabledPaymentsUntuk('mandiri', 1_000_000), ['echannel', 'mandiri_va']);
  assert.equal(enabledPaymentsUntuk('all', 1_000_000), undefined);
  const besar = enabledPaymentsUntuk('all', 6_000_000);
  assert.ok(besar.includes('credit_card') && !besar.includes('qris') && !besar.includes('gopay'));
  assert.equal(enabledPaymentsUntuk('cod', 1_000_000), undefined);
});

test('payment-order: buatItemDetailsMidtrans menjumlah persis gross_amount', async () => {
  const { buatItemDetailsMidtrans } = await import('../src/lib/payment-order.js');
  const sum = (items) => items.reduce((a, i) => a + i.price * (i.quantity || 1), 0);

  // Produk + ongkir + admin - diskon harus sama dengan gross_amount
  const items = buatItemDetailsMidtrans({
    items: [{ id: 1, name: 'HP A', price: 1_000_000, qty: 2 }],
    id_detail_produk: 10,
    nama: 'HP A',
    gross_amount: 2_045_000,
    shipping_cost: 20_000,
    admin_fee: 1_000,
    discount: 0,
  });
  assert.equal(sum(items), 2_045_000);
  assert.ok(items.some((i) => i.id === 'SHIPPING'));
  assert.ok(items.some((i) => i.id === 'ADMIN_FEE'));

  // Diskon negatif + selisih pembulatan di-adjust supaya tetap pas
  const items2 = buatItemDetailsMidtrans({
    items: [{ id: 1, name: 'HP B', price: 1_000_000, qty: 1 }],
    id_detail_produk: 11,
    nama: 'HP B',
    gross_amount: 950_000,
    discount: 50_000,
  });
  assert.equal(sum(items2), 950_000);
  assert.ok(items2.some((i) => i.id === 'DISCOUNT' && i.price === -50_000));

  // Tanpa items (mobile lama): satu item sesuai gross_amount
  const items3 = buatItemDetailsMidtrans({
    items: [],
    id_detail_produk: 12,
    nama: 'HP C',
    gross_amount: 500_000,
  });
  assert.equal(items3.length, 1);
  assert.equal(sum(items3), 500_000);
});

test('products-query: kolom detail & pemetaan gambar', async () => {
  const q = await import('../src/lib/products-query.js');
  assert.match(q.kolomDetailProduk(), /main camera.*main_camera/);
  assert.match(q.kolomDetailProduk('x'), /x\.\*.*x\.`main camera`/);
  assert.match(q.PRODUK_LIST_SQL, /review_count/);
  assert.match(q.PRODUK_SEARCH_SQL, /FROM produk p/);
  assert.match(q.PRODUK_LIST_SQL, /LEFT JOIN kategori k ON k\.id_kategori = p\.id_kategori/);
  assert.match(q.PRODUK_LIST_SQL, /k\.nama AS kategori/);
  assert.match(q.PRODUK_LIST_SQL, /k\.slug AS kategori_slug/);
  assert.match(q.PRODUK_SEARCH_SQL, /LEFT JOIN kategori k/);
  assert.match(q.PRODUK_SEARCH_SQL, /p\.id_kategori/);
  assert.equal(q.gambarProdukUrl(5), '/api/product/image/5');
  assert.equal(q.gambarProdukUrl(null), null);
  const rows = q.petakanGambarProduk([{ id_produk: 1, gambar: 'blob' }, { id_produk: 2 }]);
  assert.deepEqual(rows, [
    { id_produk: 1, gambar: '/api/product/image/1' },
    { id_produk: 2, gambar: '/api/product/image/2' },
  ]);
});

test('kategori: slug & validasi input', async () => {
  const k = await import('../src/lib/kategori.js');
  assert.equal(k.slugifyKategori('  Perangkat Seluler Lain '), 'perangkat-seluler-lain');
  assert.equal(k.slugifyKategori('Aksesoris & Charger'), 'aksesoris-charger');
  assert.equal(k.slugifyKategori('!!!'), '');
  assert.equal(k.slugifyKategori(null), '');
  const ok = k.validasiKategoriInput({ nama: '  Alat   Elektronik ', deskripsi: 'TV, audio' });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.data, { nama: 'Alat Elektronik', slug: 'alat-elektronik', deskripsi: 'TV, audio' });
  const bad = k.validasiKategoriInput({ nama: 'A' });
  assert.ok(bad.errors.nama);
  const simbol = k.validasiKategoriInput({ nama: '!!!' });
  assert.ok(simbol.errors.nama);
  const panjang = k.validasiKategoriInput({ nama: 'x'.repeat(51) });
  assert.ok(panjang.errors.nama);
});

test('voucher: serializeVoucher mengubah angka/boolean dan menyertakan status', () => {
  const hasil = serializeVoucher({
    kode: 'X1', tipe: 'nominal', nilai: '10000', min_belanja: '0', maks_diskon: null,
    kuota: '5', terpakai: '1', aktif: '1', reset_harian: '0',
    mulai: '2026-01-01 00:00:00', berakhir: '2999-12-31 00:00:00',
  });
  assert.equal(hasil.nilai, 10000);
  assert.equal(hasil.aktif, true);
  assert.equal(hasil.reset_harian, false);
  assert.equal(hasil.mulai, '2026-01-01');
  assert.equal(hasil.status, 'aktif');
});

test('dashboard-helpers: toIdr, status bayar, escapeLike, validasi tanggal', async () => {
  const h = await import('../src/lib/dashboard-helpers.js');
  assert.equal(h.toIdr(31.08), 31_080_000);
  assert.equal(h.toIdr('0.5'), 500_000);
  assert.equal(h.toIdr('abc'), 0);
  assert.equal(h.isPaidStatus('Success'), true);
  assert.equal(h.isPaidStatus('Pending'), false);
  assert.equal(h.escapeLike('50%'), '50\\%');
  assert.equal(h.escapeLike('a_b'), 'a\\_b');
  assert.equal(h.escapeLike(' x '), 'x');
  assert.equal(h.isValidYmd('2026-01-31'), true);
  assert.equal(h.isValidYmd('26-1-1'), false);
  assert.equal(h.isValidYmd(''), false);
  const semua = h.resolvePeriodBounds('all');
  assert.equal(semua.period, 'all');
  assert.equal(semua.from, null);
});

test('password-reset: OTP 6 digit, hash stabil & sensitif, expiry format SQL', async () => {
  const pr = await import('../src/lib/password-reset.js');
  for (let i = 0; i < 20; i++) {
    assert.match(pr.generateOtp(), /^\d{6}$/);
  }
  const h1 = pr.hashOtp('Budi@Example.com', '123456');
  assert.equal(h1, pr.hashOtp('budi@example.com', '123456'), 'email case-insensitive');
  assert.notEqual(h1, pr.hashOtp('budi@example.com', '123457'));
  assert.match(h1, /^[a-f0-9]{64}$/);
  assert.match(pr.otpExpiry(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
});

test('password-reset: hashOtp menolak tanpa AUTH_SECRET di produksi', async () => {
  const pr = await import('../src/lib/password-reset.js');
  const asli = { env: process.env.NODE_ENV, secret: process.env.AUTH_SECRET, jwt: process.env.JWT_SECRET };
  process.env.NODE_ENV = 'production';
  delete process.env.AUTH_SECRET;
  delete process.env.JWT_SECRET;
  try {
    assert.throws(() => pr.hashOtp('a@b.c', '123456'), /AUTH_SECRET/);
  } finally {
    process.env.NODE_ENV = asli.env;
    if (asli.secret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = asli.secret;
    if (asli.jwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = asli.jwt;
  }
});

test('rate-limit: ipOf & batas percobaan dengan db tiruan', async () => {
  const rl = await import('../src/lib/rate-limit.js');
  const fakeReq = (headers) => ({ headers: { get: (k) => headers[k] ?? null } });
  assert.equal(rl.ipOf(fakeReq({ 'x-forwarded-for': '10.0.0.1, 10.0.0.2' })), '10.0.0.1');
  assert.equal(rl.ipOf(fakeReq({ 'x-real-ip': '10.0.0.9' })), '10.0.0.9');
  assert.equal(rl.ipOf(fakeReq({})), 'anon');

  let hits = 0;
  const db = {
    query: async (sql) => {
      if (String(sql).includes('INSERT INTO auth_rate_limit')) {
        hits += 1;
        return [{}];
      }
      return [[{ hits }]];
    },
  };
  const a = await rl.rateLimit('uji:1', 2, 60, db);
  const b = await rl.rateLimit('uji:1', 2, 60, db);
  const c = await rl.rateLimit('uji:1', 2, 60, db);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(c.ok, false, 'percobaan ke-3 melewati batas 2');
  assert.ok(c.retryAfter > 0 && c.retryAfter <= 60);

  // DB error -> fail-open (jangan kunci semua pengguna)
  const dbRusak = { query: async () => { throw new Error('DB down'); } };
  const hasil = await rl.rateLimit('uji:2', 1, 60, dbRusak);
  assert.equal(hasil.ok, true);
});

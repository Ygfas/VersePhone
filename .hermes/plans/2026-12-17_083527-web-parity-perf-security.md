# Rencana: verse-web naik kelas (parity mobile, performa, keamanan, tema + scroll effect)

Tanggal: 2026-12-17 08:35 WIB
Repo target: `D:\Coding\next\versephone-lanjutan\verse-web` (Next 16.1.6, App Router, JSX, Tailwind v4, mysql2, Midtrans, deploy Vercel)
Repo referensi (READ-ONLY, jangan diedit sama sekali): `D:\Coding\next\versephone-lanjutan\verse-mobile`

---

## 1. Goal

Meningkatkan verse-web agar setara fitur dengan verse-mobile (tanpa menyentuh kode mobile), sekaligus memperbaiki keamanan sesi/otorisasi, performa render & query, dan konsistensi tema web (biru #2196F3) dengan efek scroll-trigger memakai `motion/react` yang sudah terpasang — dengan aturan: komponen lama yang masih layak dipakai TIDAK ditulis ulang.

---

## 2. Current context / temuan (hasil inspeksi read-only)

Ini yang sudah diverifikasi di repo, bukan asumsi:

| Area | Kondisi sekarang | Bukti |
|---|---|---|
| Keranjang | Masih data mock hardcoded | `src/app/(main)/cart/page.jsx:9` `export const INITIAL_CART = [...]` (320 baris, isinya dummy) |
| Checkout | Tidak ada halaman web; hanya halaman `payment` manual-transfer | tidak ada `src/app/checkout`; endpoint `POST /api/payment` sudah lengkap (multipart + JSON/Midtrans) |
| Riwayat pesanan | Tidak ada halaman; API ada tapi **tanpa auth** | `src/app/api/transaksi/route.js:8-13` baca `id_user`/`email` dari query string → siapa pun bisa lihat pesanan orang lain |
| Cookie sesi | JSON polos, tidak bertanda tangan | `src/app/api/login/route.js:67` set `user_session` = `JSON.stringify(userData)`; `src/proxy.js:43` & `src/app/(main)/layout.js:26` `JSON.parse` tanpa verifikasi → cookie bisa dipalsukan, cookie rusak = 500 |
| Token HMAC | Sudah ada, tapi hanya dipakai mobile (Bearer) | `src/lib/admin-auth.js:29 signAuthToken`, `:45 verifyAuthToken` (HMAC-SHA256 + exp) |
| Rate limit | Tidak ada | tidak ada referensi di `src/app/api/auth/*`, `login`, `register` |
| Alamat | Tabel DB sudah ada | `alamat_user` dipakai di `src/app/api/payment/route.js:65` dan `:379`; belum ada API/CRUD user |
| List produk | 1 produk = N baris (JOIN ke semua varian) | `src/app/api/product/route.js:12` `LEFT JOIN detail_produk d ON p.id_produk = d.id_produk` tanpa dedupe |
| Gambar | Banyak `<img>` mentah; sebagian endpoint kirim base64 | lint 11 warning `no-img-element`; `src/app/(main)/products/page.jsx:33` bikin data-URI base64 |
| Home | Tinggi layout dipaksa angka mati | `src/app/(main)/page.jsx:25` `h-[4300px] sm:h-[4600px] 2xl:h-[4800px]` |
| Motion | `motion` 12 + `gsap` terpasang; primitif sudah banyak | `src/components/ui/{hero-parallax,scroll-progress,dia-text-reveal,text-animate,wobble-card,SpotlightCard,sticky-banner,progressive-blur}.jsx` |
| Tema | Token shadcn netral (primary hitam), bukan biru brand | `src/app/globals.css:93` `--primary: oklch(0.205 0 0)` |
| Lint | Baseline **8 error, 24 warning** | `npm run lint` → "✖ 32 problems (8 errors, 24 warnings)" |
| Wishlist | Tidak ada (mobile: `verse-mobile/src/store/wishlist.js`) | — |
| Artikel/promo/notif | API ada, halaman user belum ada | `src/app/api/{artikel,iklan,carousel,voucher,notifications}/route.js` |
| Test | Tidak ada framework test | `package.json` hanya `dev/build/start/lint/reconcile/verify:api` |

Keputusan yang sudah disepakati user:
- Keranjang → **tabel DB `cart_item` + API** (lintas device).
- Cookie sesi → **boleh diganti token HMAC** pakai `signAuthToken/verifyAuthToken`, semua pembaca cookie disesuaikan. Konsekuensi: semua sesi lama invalid sekali saat deploy (user login ulang).
- Deploy → **Vercel** (serverless: rate limit tidak boleh in-memory).
- Verifikasi → **`npm run lint` + `npm run build` + smoke manual/curl** (tidak menambah framework test).
- Cakupan → bertahap, tiap fase bisa berhenti: **cart DB → checkout → riwayat → profil/alamat → wishlist → artikel/voucher/notifikasi**, plus fondasi (keamanan, tema, scroll effect, performa).

### Aturan kerja (wajib, biar tidak merusak yang sudah jalan)
1. Jangan edit apa pun di `verse-mobile`. Baca saja sebagai referensi perilaku.
2. Komponen lama yang masih layak (`hero-parallax`, `content`, `navbar`, `card-modal`, `apple-cards-carousel`, `dia-text-reveal`, dll.) **dipakai apa adanya**. Kalau harus diubah, ubah sesedikit mungkin (1–5 baris) dan jelaskan alasannya di commit message.
3. Semua halaman baru pakai token tema yang sudah ada (`bg-background`, `text-foreground`, `border-border`, `--primary`) + token brand baru. Jangan hardcode `bg-blue-500` baru; pakai `bg-primary`.
4. Tiap task = 1 commit kecil. Format commit: `feat(web): ...`, `fix(web): ...`, `perf(web): ...`, `sec(web): ...`.

---

## 3. Architecture / pendekatan

Sesi web dipindah ke token HMAC yang sudah dipakai mobile (satu fungsi, dipindah ke `src/lib/auth-token.js`, `admin-auth.js` tinggal re-export) sehingga `proxy.js`, layout server, dan semua route API memverifikasi tanda tangan yang sama; otorisasi resource user selalu dari sesi, bukan dari query string. Data user-scoped (cart, wishlist, alamat, riwayat) disajikan route handler baru berbasis `getSessionUser()` + pool `mysql2` yang sudah ada, dengan skema tambahan dibuat idempoten oleh script `scripts/migrate-web.mjs`. Tampilan memakai token tema yang dilengkapi brand biru + satu wrapper reveal berbasis `motion/react` (`whileInView` + `useReducedMotion`) yang dipakai ulang di section-section, bukan komponen animasi baru per halaman.

---

## 4. Fase 0 — Fondasi: keamanan, tema, motion, higiene

### Task 0.1 — Pisahkan helper token ke `src/lib/auth-token.js`
**File baru:** `src/lib/auth-token.js` (pindahkan `getSecret`, `base64UrlEncode/Decode`, `signAuthToken`, `verifyAuthToken` dari `src/lib/admin-auth.js`, tanpa mengubah perilaku).

```js
// src/lib/auth-token.js
import crypto from "crypto";

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getSecret() {
  return (
    process.env.AUTH_SECRET ||
    process.env.JWT_SECRET ||
    `${process.env.MYSQL_DATABASE || "db_versephone"}:${process.env.MIDTRANS_SERVER_KEY || "verse-local-secret"}`
  );
}

function b64u(input) {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function unb64u(input) {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString("utf8");
}

export function signAuthToken(user) {
  const payload = {
    id_user: user.id_user,
    username: user.username,
    email: user.email,
    role: String(user.role || "user").toLowerCase(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", getSecret()).update(encodedPayload).digest();
  return `${encodedPayload}.${b64u(sig)}`;
}

export function verifyAuthToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  const expected = b64u(crypto.createHmac("sha256", getSecret()).update(encodedPayload).digest());
  const a = Buffer.from(encodedSig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(unb64u(encodedPayload));
    if (!payload?.id_user || !payload?.exp || Date.now() > payload.exp) return null;
    return {
      id_user: payload.id_user,
      username: payload.username,
      email: payload.email,
      role: String(payload.role || "user").toLowerCase(),
    };
  } catch {
    return null;
  }
}
```

**Ubah:** `src/lib/admin-auth.js` — hapus 4 fungsi di atas, ganti dengan re-export (semua pemanggil lama tetap jalan):

```js
import { signAuthToken, verifyAuthToken } from "@/lib/auth-token";
export { signAuthToken, verifyAuthToken };
```

**Verifikasi:**
```bash
cd /d/Coding/next/versephone-lanjutan/verse-web
grep -rn "signAuthToken\|verifyAuthToken" src | grep -v "src/lib/auth-token.js"
# expected: masih ada pemanggil di admin-auth.js, api/login, api/profile, dst — tidak ada yang error import
npm run build 2>&1 | tail -5
# expected: "✓ Compiled successfully" / "Route (app)" terdaftar, exit 0
```
Commit: `refactor(web): pindahkan helper session token ke auth-token.js`

### Task 0.2 — Cookie sesi jadi token bertanda tangan
**File yang diubah (setiap penulisan cookie):**
- `src/app/api/login/route.js:75-76` → sudah menghitung `const token = signAuthToken(userData);`, jadi cukup ganti isi cookie:
```js
cookieStore.set("user_session", token, {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  maxAge: 60 * 60 * 24 * 7, // sama dengan TTL token (7 hari)
  path: "/",
});
```
- `src/app/api/auth/google/route.js:98`, `src/app/api/auth/google-token/route.js:67`, `src/app/api/profile/route.js:91` → pola sama: hitung `signAuthToken(...)` lalu simpan string token (bukan JSON), `maxAge` 7 hari.

**File yang diubah (setiap pembacaan cookie):**
- `src/app/(main)/layout.js:24-26`:
```js
import { verifyAuthToken } from "@/lib/auth-token";
// ...
const cookieStore = await cookies();
const user = verifyAuthToken(cookieStore.get("user_session")?.value);
```
- `src/lib/admin-auth.js` `getSessionUser()`: ganti blok `JSON.parse(raw)` jadi
```js
const verified = verifyAuthToken(raw);
if (!verified) return null;
return verified;
```
- `src/proxy.js`: tulis ulang pengecekan (blok CORS `/api` di atasnya TIDAK diubah):

```js
import { NextResponse } from "next/server";
import { verifyAuthToken } from "@/lib/auth-token";

export function proxy(request) {
  const path = request.nextUrl.pathname;
  // ... blok CORS /api persis seperti sekarang, jangan diubah ...

  const user = verifyAuthToken(request.cookies.get("user_session")?.value);
  const isAdmin = user?.role === "admin";

  if (path.startsWith("/dashboard")) {
    if (!user) return NextResponse.redirect(new URL("/login", request.url));
    if (!isAdmin) return NextResponse.redirect(new URL("/", request.url));
  }

  if (path.startsWith("/login") || path.startsWith("/register")) {
    if (user) return NextResponse.redirect(new URL(isAdmin ? "/dashboard" : "/", request.url));
  }

  const userOnly = ["/checkout", "/riwayat", "/profil", "/alamat", "/wishlist"];
  if (userOnly.some((p) => path === p || path.startsWith(p + "/")) && !user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = { matcher: ["/api/:path*", "/dashboard/:path*", "/login", "/register", "/checkout", "/riwayat", "/profil", "/alamat", "/wishlist"] };
```

Catatan runtime: di Next 16 `proxy.js` jalan di Node runtime, jadi `node:crypto` aman. Kalau `npm run build` melempar error edge/runtime, buat varian WebCrypto di `auth-token.js` (fungsi `verifyAuthTokenAsync` memakai `crypto.subtle`) dan pakai itu di `proxy.js` saja — jangan ubah yang lain.

**Verifikasi (script sekali pakai, simpan di `scripts/verify-session.mjs`):**
```js
// scripts/verify-session.mjs
import { signAuthToken, verifyAuthToken } from "../src/lib/auth-token.js";
const token = signAuthToken({ id_user: 1, username: "a", email: "a@b.c", role: "user" });
console.assert(verifyAuthToken(token)?.id_user === 1, "token valid harus lolos");
console.assert(verifyAuthToken(token.slice(0, -2) + "xy") === null, "tanda tangan dipalsukan harus ditolak");
console.assert(verifyAuthToken('{"id_user":1,"role":"admin"}') === null, "JSON polos harus ditolak");
console.log("OK session token");
```
```bash
node --experimental-strip-types scripts/verify-session.mjs   # atau: node scripts/verify-session.mjs (file .mjs, tanpa import alias @)
# expected: "OK session token", exit 0
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/dashboard   # expected: 307/302 (redirect ke /login)
```
Commit: `sec(web): cookie sesi pakai token HMAC bertanda tangan`

### Task 0.3 — Rate limit login/register/forgot-password (DB-backed, cocok Vercel)
**File baru:** `src/lib/rate-limit.js`
```js
import pool from "@/lib/db";

export async function rateLimit<K extends string>(key: K, limit = 5, windowSec = 60) {
  const now = Date.now();
  const windowStartMs = Math.floor(now / (windowSec * 1000)) * windowSec * 1000;
  const windowStart = new Date(windowStartMs).toISOString().slice(0, 19).replace("T", " ");
  await pool.query(
    `INSERT INTO auth_rate_limit (rl_key, window_start, hits) VALUES (?, ?, 1)
     ON DUPLICATE KEY UPDATE
       hits = IF(window_start = VALUES(window_start), hits + 1, 1),
       window_start = VALUES(window_start)`,
    [key, windowStart]
  );
  const [[row]] = await pool.query("SELECT hits FROM auth_rate_limit WHERE rl_key = ?", [key]);
  const hits = Number(row?.hits || 1);
  return {
    ok: hits <= limit,
    retryAfter: Math.ceil((windowStartMs + windowSec * 1000 - now) / 1000),
  };
}

export function ipOf(req) {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "anon";
}
```
**Pemakaian** di awal handler POST (setelah `request.json()` bila perlu):
- `src/app/api/login/route.js` → `const rl = await rateLimit(\`login:${ipOf(request)}\`, 5, 60); if (!rl.ok) return NextResponse.json({ message: "Terlalu banyak percobaan. Coba lagi nanti." }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });`
- `src/app/api/register/route.js` → limit 3 / 10 menit.
- `src/app/api/auth/forgot-password/route.js` → limit 3 / 10 menit per IP.

DDL ditambahkan di Task 0.5.

**Verifikasi:**
```bash
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w "$i:%{http_code} " -X POST http://localhost:3000/api/login -H 'content-type: application/json' -d '{"emailOrUsername":"x@x.x","password":"salah"}'; done; echo
# expected: 401 401 401 401 401 429
```
Commit: `sec(web): rate limit pada login/register/forgot-password`

### Task 0.4 — Otorisasi resource user (tutup IDOR)
- `src/app/api/transaksi/route.js` GET: sesi jadi sumber kebenaran.
```js
import { getSessionUser } from "@/lib/admin-auth";
// di awal GET:
const session = await getSessionUser(req);
if (!session) return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
const isAdmin = session.role === "admin";
const id_user = isAdmin ? (searchParams.get("id_user") || null) : session.id_user;
if (!isAdmin && !id_user) return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
```
Lalu `WHERE` yang ada tetap, tapi untuk non-admin **abaikan** `username`/`email`/`order_ids` dari query (hanya boleh `t.id_user = ?`). PATCH (`:151`) juga wajib `requireAdmin(req)` atau cek `session.id_user` pemilik transaksi.
- `src/app/api/voucher/route.js:20` → hapus kepercayaan pada `searchParams.get("id_user")`, pakai `session?.id_user` saja.
- `src/app/api/payment/status/route.js` + `src/app/api/payment/sync/route.js` → pastikan `kode_transaksi` yang diakses milik `session.id_user` (kecuali admin). Kalau belum ada cek, tambahkan query `AND t.id_user = ?`.

**Verifikasi:**
```bash
curl -s -o /dev/null -w '%{http_code}\n' 'http://localhost:3000/api/transaksi?id_user=1'   # expected: 401
curl -s 'http://localhost:3000/api/transaksi' -H 'Authorization: Bearer <token-user-A>' | head -c 200  # expected: hanya transaksi user A
```
Commit: `sec(web): transaksi & voucher ambil identitas dari sesi, bukan query`

### Task 0.5 — Migrasi skema & security header
**File baru:** `scripts/migrate-web.mjs` (idempoten, jalankan manual sekali, aman diulang)
```js
import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);

const pool = mysql.createPool({
  host: env.MYSQL_HOST, user: env.MYSQL_USER, password: env.MYSQL_PASSWORD,
  database: env.MYSQL_DATABASE, multipleStatements: true,
});

const statements = [
  `CREATE TABLE IF NOT EXISTS auth_rate_limit (
     rl_key VARCHAR(191) NOT NULL PRIMARY KEY,
     window_start DATETIME NOT NULL,
     hits INT NOT NULL DEFAULT 1
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS cart_item (
     id_cart INT AUTO_INCREMENT PRIMARY KEY,
     id_user INT NOT NULL,
     id_detail_produk INT NOT NULL,
     qty INT NOT NULL DEFAULT 1,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
     UNIQUE KEY uniq_user_variant (id_user, id_detail_produk),
     KEY idx_cart_user (id_user)
   ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS wishlist (
     id_user INT NOT NULL,
     id_produk INT NOT NULL,
     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
     PRIMARY KEY (id_user, id_produk)
   ) ENGINE=InnoDB`,
];

for (const sql of statements) {
  await pool.query(sql);
  console.log("OK:", sql.split("\n")[0].slice(0, 60));
}
await pool.end();
```
Index tambahan (jalankan hanya bila belum ada — MySQL tak punya `CREATE INDEX IF NOT EXISTS`, cek `information_schema`):
```js
const [[{ n }]] = await pool.query(
  `SELECT COUNT(*) n FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'transaksi' AND index_name = 'idx_transaksi_user'`
);
if (n === 0) await pool.query("CREATE INDEX idx_transaksi_user ON transaksi (id_user)");
console.log("index idx_transaksi_user:", n === 0 ? "dibuat" : "sudah ada");
```

**Ubah `next.config.mjs`** (header keamanan; CSP sengaja belum — Midtrans `snap.js` + inline script Next butuh nonce, lihat Risks):
```js
const nextConfig = {
  images: { remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }] },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      ],
    }];
  },
};
```

**Verifikasi:**
```bash
node scripts/migrate-web.mjs          # expected: "OK: CREATE TABLE IF NOT EXISTS auth_rate_limit" dst, tanpa error
node scripts/migrate-web.mjs          # expected: hasil sama (idempoten)
curl -sI http://localhost:3000/ | grep -i 'x-content-type-options\|referrer-policy'   # expected: dua header muncul
```
Commit: `sec(web): skema cart/wishlist/rate-limit + security header`

### Task 0.6 — Token tema brand + wrapper reveal
**Ubah `src/app/globals.css`** (blok `:root` mulai baris 85 dan `.dark` baris 120; JANGAN hapus token lain):
```css
/* tambahkan di dalam @theme inline */
  --color-brand: #2196f3;
  --color-brand-strong: #0d47a1;
  --color-brand-soft: #e3f2fd;

/* ganti di :root */
  --primary: #2196f3;
  --primary-foreground: #ffffff;
  --ring: #2196f3;

/* ganti di .dark */
  --primary: #64b5f6;
  --primary-foreground: #0d1b2a;
  --ring: #64b5f6;
```

**File baru:** `src/components/ui/reveal.jsx` (~35 baris; dipakai berulang, jadi satu komponen ini layak dibuat)
```jsx
"use client";
import { motion, useReducedMotion } from "motion/react";

export default function Reveal({ children, delay = 0, y = 24, className = "" }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
```

**Pakai** (tanpa mengubah markup dalam): bungkus grid di `src/app/(main)/products/page.jsx` (grid hasil map `ProductCard`) dan `<section>` di `src/components/main/footer.jsx` yang belum dianimasikan. Jangan bungkus komponen yang sudah pakai `useScroll`/`whileInView` sendiri (`HeroParallax`, `DiaTextReveal`, `TextAnimate`) — itu animasi ganda.

**Verifikasi:**
```bash
npm run build 2>&1 | tail -5        # expected: sukses
# smoke: buka http://localhost:3000/products → kartu muncul saat di-scroll, tanpa layout shift
```
Commit: `feat(web): token brand biru + Reveal scroll wrapper`

### Task 0.7 — Bersihkan 8 error lint (gate harus hijau)
Target file + penyebab (dari `npm run lint`):
- `src/app/dashboard/artikel/page.jsx:26`, `src/app/dashboard/laporan/page.jsx:31`, `src/components/products/card-modal.jsx:18`, `src/components/ui/animated-theme-toggler.jsx:22`, `src/components/ui/dialog.jsx:55` → "Calling setState synchronously within an effect". Fix minimal: pindahkan nilai awal ke `useState(() => ...)`; kalau memang harus async (baca localStorage/props browser), bungkus `queueMicrotask(() => setX(...))` di dalam effect.
- `src/components/ui/apple-cards-carousel.jsx:32` & `:121` → "Cannot access variable before it is declared": pindahkan deklarasi `const scrollLeft = () => ...` ke bawah setelah `scrollRight`/variabel yang dirujuk, atau ubah jadi `function scrollLeft() {}` (hoisted).
- `src/components/ui/dia-text-reveal.jsx:93` → "Cannot access refs during render": ganti pembacaan `ref.current` saat render dengan `useEffect`/`useState` turunan.

**Verifikasi:**
```bash
npm run lint 2>&1 | tail -3
# expected: "✖ 0 problems" atau minimal tidak ada baris "error" (warning boleh sisa)
```
Commit: `chore(web): betulkan 8 error react-hooks agar lint hijau`

---

## 5. Fase 1 — Keranjang berbasis DB

### Task 1.1 — API cart
**File baru:** `src/app/api/cart/route.js`
```js
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

async function auth(req) {
  const user = await getSessionUser(req);
  if (!user) return { error: NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 }) };
  return { user };
}

const SELECT = `
  SELECT c.id_cart, c.id_detail_produk, c.qty, dp.RAM, dp.ROM, dp.warna, dp.harga, dp.stok,
         p.id_produk, p.nama AS brand, COALESCE(p.jenis, p.nama) AS nama_produk
    FROM cart_item c
    JOIN detail_produk dp ON dp.id_detail_produk = c.id_detail_produk
    JOIN produk p ON p.id_produk = dp.id_produk
   WHERE c.id_user = ?
   ORDER BY c.id_cart ASC`;

export async function GET(req) {
  const { user, error } = await auth(req);
  if (error) return error;
  const [rows] = await pool.query(SELECT, [user.id_user]);
  return NextResponse.json(
    rows.map((r) => ({ ...r, harga: Number(r.harga), image: `/api/product/image/${r.id_produk}` }))
  );
}

export async function POST(req) {
  const { user, error } = await auth(req);
  if (error) return error;
  const { items } = await req.json();
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "items wajib diisi." }, { status: 400 });
  }
  for (const it of items) {
    const idDetail = Number(it.id_detail_produk);
    const qty = Math.min(99, Math.max(1, Number(it.qty) || 1));
    if (!idDetail) continue;
    const [[v]] = await pool.query(
      "SELECT id_detail_produk FROM detail_produk WHERE id_detail_produk = ? LIMIT 1", [idDetail]
    );
    if (!v) continue; // tolak varian yang tidak ada
    await pool.query(
      `INSERT INTO cart_item (id_user, id_detail_produk, qty) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE qty = GREATEST(qty, VALUES(qty))`,
      [user.id_user, idDetail, qty]
    );
  }
  const [rows] = await pool.query(SELECT, [user.id_user]);
  return NextResponse.json(rows.map((r) => ({ ...r, harga: Number(r.harga), image: `/api/product/image/${r.id_produk}` })));
}

export async function PUT(req) {
  const { user, error } = await auth(req);
  if (error) return error;
  const { id_detail_produk, qty } = await req.json();
  const idDetail = Number(id_detail_produk);
  if (!idDetail) return NextResponse.json({ error: "id_detail_produk wajib." }, { status: 400 });
  if (Number(qty) <= 0) {
    await pool.query("DELETE FROM cart_item WHERE id_user = ? AND id_detail_produk = ?", [user.id_user, idDetail]);
    return NextResponse.json({ ok: true });
  }
  await pool.query(
    "UPDATE cart_item SET qty = ? WHERE id_user = ? AND id_detail_produk = ?",
    [Math.min(99, Math.max(1, Number(qty) || 1)), user.id_user, idDetail]
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(req) {
  const { user, error } = await auth(req);
  if (error) return error;
  const { searchParams } = new URL(req.url);
  if (searchParams.get("all") === "1") {
    await pool.query("DELETE FROM cart_item WHERE id_user = ?", [user.id_user]);
  } else {
    const idDetail = Number(searchParams.get("id_detail_produk"));
    if (!idDetail) return NextResponse.json({ error: "id_detail_produk wajib." }, { status: 400 });
    await pool.query("DELETE FROM cart_item WHERE id_user = ? AND id_detail_produk = ?", [user.id_user, idDetail]);
  }
  return NextResponse.json({ ok: true });
}
```

**Verifikasi:**
```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/login -H 'content-type: application/json' \
  -d '{"emailOrUsername":"<email-test>","password":"<pass-test>"}' | grep -o '"token":"[^"]*' | cut -d'"' -f4)
curl -s -X POST http://localhost:3000/api/cart -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"items":[{"id_detail_produk":1,"qty":2}]}'          # expected: JSON array berisi 1 baris qty 2
curl -s http://localhost:3000/api/cart -H "Authorization: Bearer $TOKEN" | head -c 200
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/cart   # expected: 401 (tanpa token)
```
Commit: `feat(web): API cart_item (GET/POST/PUT/DELETE)`

### Task 1.2 — Store cart web + merge tamu→server
**File baru:** `src/lib/cart-store.js`
```js
"use client";
import { useSyncExternalStore } from "react";

const GUEST_KEY = "verse_cart_guest";
let items = [];
let hydrated = false;
const listeners = new Set();

const emit = () => listeners.forEach((l) => l());
function setItems(next) { items = next; emit(); }
function readGuest() {
  try { return JSON.parse(localStorage.getItem(GUEST_KEY) || "[]"); } catch { return []; }
}
function writeGuest(next) {
  try { localStorage.setItem(GUEST_KEY, JSON.stringify(next)); } catch {}
}

export function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }
export function getSnapshot() { return items; }
export function useCart() { return useSyncExternalStore(subscribe, getSnapshot, () => []); }

export async function hydrate(user) {
  if (hydrated) return;
  hydrated = true;
  if (!user?.id_user) { setItems(readGuest()); return; }
  const guest = readGuest();
  if (guest.length) {
    await fetch("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: guest.map((g) => ({ id_detail_produk: g.id_detail_produk, qty: g.qty })) }),
    }).catch(() => {});
    writeGuest([]);
  }
  await refresh();
}

export async function refresh() {
  const res = await fetch("/api/cart").catch(() => null);
  if (res?.ok) setItems(await res.json());
}

// ponytail: sumber ganda (DB bila login, localStorage bila tamu). Naikkan ke DB guest
// lewat cookie anonim kalau nanti keranjang tamu perlu lintas device.
export async function addItem(item, qty = 1, user) {
  if (user?.id_user) {
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [{ id_detail_produk: item.id_detail_produk, qty }] }),
    });
    if (res.ok) setItems(await res.json());
    return;
  }
  const next = [...items];
  const i = next.findIndex((x) => x.id_detail_produk === item.id_detail_produk);
  if (i >= 0) next[i] = { ...next[i], qty: next[i].qty + qty };
  else next.push({ ...item, qty });
  setItems(next); writeGuest(next);
}

export async function updateQty(idDetail, qty, user) {
  if (user?.id_user) {
    await fetch("/api/cart", { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id_detail_produk: idDetail, qty }) });
    return refresh();
  }
  const next = qty <= 0 ? items.filter((x) => x.id_detail_produk !== idDetail)
    : items.map((x) => (x.id_detail_produk === idDetail ? { ...x, qty } : x));
  setItems(next); writeGuest(next);
}

export async function removeItem(idDetail, user) {
  if (user?.id_user) { await fetch(`/api/cart?id_detail_produk=${idDetail}`, { method: "DELETE" }); return refresh(); }
  const next = items.filter((x) => x.id_detail_produk !== idDetail);
  setItems(next); writeGuest(next);
}
```
Panggil `hydrate(user)` sekali di `src/app/(main)/layout.js` tidak bisa (server) — panggil di komponen client: buat `src/components/main/cart-hydrator.jsx`:
```jsx
"use client";
import { useEffect } from "react";
import { hydrate } from "@/lib/cart-store";
export default function CartHydrator({ user }) {
  useEffect(() => { hydrate(user); }, [user?.id_user]);
  return null;
}
```
lalu render `<CartHydrator user={user} />` di `src/app/(main)/layout.js` (di dalam `<body>`, setelah `<Navbar/>`).

**Verifikasi:** `npm run build` sukses; buka `/cart` sebagai tamu → isi keranjang tetap ada setelah reload (localStorage `verse_cart_guest`).
Commit: `feat(web): store cart web + merge keranjang tamu ke DB`

### Task 1.3 — Halaman `/cart` pakai data nyata (UI dipertahankan)
**File diubah:** `src/app/(main)/cart/page.jsx` — JANGAN tulis ulang JSX. Hapus `INITIAL_CART` (baris 9–~120) dan lakukan penggantian minimal:

```jsx
import { useCart, updateQty, removeItem } from "@/lib/cart-store";
// di dalam komponen:
const cart = useCart();
const [selected, setSelected] = useState(new Set());
```
Pemetaan field saat render (semua tempat yang sekarang baca `item.name/basePrice/price/qty/selectedColor/...`):
| field lama | field baru dari DB |
|---|---|
| `item.id` | `item.id_cart` |
| `item.name` | `item.nama_produk` |
| `item.price` | `item.harga` (sudah rupiah) |
| `item.image` | `item.image` (endpoint `/api/product/image/:id`) |
| `item.qty` | `item.qty` |
| `item.selectedColor` | `item.warna` |
| `item.selectedStorage` | `item.ROM` |
| `item.selectedRam` | `item.RAM` |
| `item.options.*` | hapus (varian sudah fixed per baris) |
| tombol `+/−` | `updateQty(item.id_detail_produk, item.qty ± 1, user)` |
| tombol hapus | `removeItem(item.id_detail_produk, user)` |

Kosongkan state `checked` → ganti dengan `selected` (Set of `id_detail_produk`). Tombol "Checkout" `href={`/checkout?items=${[...selected].join(",")}`}` dan disabled bila kosong. Total dihitung dari `cart.filter(x => selected.has(x.id_detail_produk))`.
`user` didapat dari `import { useSession } from ...` — **tidak ada**; pakai `fetch('/api/auth/session')` sekali via effect, atau lebih murah: kirim `user` sebagai prop dari server lewat wrapper. Pilihan termurah: ubah `/cart/page.jsx` tetap client tapi tambahkan `const [user, setUser] = useState(null); useEffect(() => { fetch('/api/auth/session').then(r => r.ok ? r.json() : null).then(j => setUser(j?.user || null)); }, []);` — endpoint `src/app/api/auth/session/route.js` sudah ada, cek bentuk responsnya sebelum dipakai.

**Verifikasi:**
```bash
npm run build 2>&1 | tail -5           # expected: sukses
# smoke: login → /products → tambah ke cart (dari detail produk) → /cart menampilkan baris dari DB
# reload halaman → qty tetap. Buka /cart di browser lain (login sama) → isi keranjang sama (bukti DB)
```
Commit: `feat(web): halaman cart baca/tulis DB, UI lama dipertahankan`

### Task 1.4 — Tombol "Tambah ke keranjang" di detail produk
**File diubah:** `src/app/(main)/products/[slug]/ProductDetailContent.jsx` (sudah ada, jangan dirombak): tombol beli yang sekarang menuju `/payment` diberi tombol sekunder "Masukkan keranjang" → `addItem({ id_detail_produk: <id varian terpilih>, ... }, qty, user)`, lalu snackbar kecil ("Masuk keranjang", pakai `sonner`? tidak ada → cukup state teks 2 detik atau `sticky-banner` yang sudah ada).
**Verifikasi:** klik tombol → `/cart` menampilkan 1 baris baru; tamu → localStorage terisi.
Commit: `feat(web): tombol tambah ke keranjang di detail produk`

---

## 6. Fase 2 — Checkout + riwayat pesanan

### Task 2.1 — Endpoint alamat minimal (dipakai checkout)
**File baru:** `src/app/api/alamat/route.js` — GET (list milik sesi), POST (tambah), PUT di `src/app/api/alamat/[id]/route.js` (ubah/hapus). Kolom mengikuti tabel `alamat_user` yang sudah dipakai `/api/payment`. **Langkah 0 wajib:** `mysql -e "SHOW CREATE TABLE alamat_user"` (atau `node scripts/inspect-db.mjs`) untuk tahu nama kolom pasti; sesuaikan SELECT/INSERT, jangan menebak.
```js
export async function GET(req) {
  const session = await getSessionUser(req);
  if (!session) return NextResponse.json({ error: "Silakan login." }, { status: 401 });
  const [rows] = await pool.query("SELECT * FROM alamat_user WHERE id_user = ? ORDER BY id_alamat DESC", [session.id_user]);
  return NextResponse.json(rows);
}
```
**Verifikasi:** `curl -s http://localhost:3000/api/alamat -H "Authorization: Bearer $TOKEN" | head -c 200` → array JSON.
Commit: `feat(web): API alamat user`

### Task 2.2 — Halaman `/checkout`
**File baru:** `src/app/(main)/checkout/page.jsx` (client). Sumber kebenaran payload = **mobile** (`verse-mobile/src/app/checkout.jsx`, read-only): buka file itu, salin struktur objek yang dikirim ke `/api/payment` (field `id_user, id_produk, first_name, user_name, alamat, no_tlp_or_email, payment_type, price, items[], shipping_cost, admin_fee, discount, voucher_code, id_alamat`). Jangan mengarang field baru — server (`src/app/api/payment/route.js:110-130`) hanya menerima daftar itu.
Alur minimal:
1. `const cart = useCart()` → item terpilih dari query `?items=id_detail,id_detail`.
2. Form: nama, email/no HP, alamat (textarea) — prefill dari `/api/profile` + alamat default dari `/api/alamat`.
3. Ringkasan: subtotal, ongkir (input sederhana / flat), total; voucher opsional via `GET /api/voucher?kode=&subtotal=&ongkir=` (sudah ada).
4. Submit → `POST /api/payment` JSON → respons berisi `snap_token`/`redirect_url` (cek respons aktual; mobile memakai `src/lib/payment.js`). Kalau `redirect_url` ada → `window.location.href = redirect_url`.
5. Setelah sukses: `DELETE /api/cart?all=1` untuk item yang checkout.

**Verifikasi:**
```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/checkout    # sebagai tamu → 307 (redirect /login)
# login → isi form → submit → diarahkan ke halaman Midtrans / dapat kode transaksi
# cek DB: SELECT kode_transaksi,status FROM transaksi ORDER BY id_transaksi DESC LIMIT 1;  → ada baris baru 'Pending'
```
Commit: `feat(web): halaman checkout terhubung /api/payment`

### Task 2.3 — Halaman `/riwayat`
**File baru:** `src/app/(main)/riwayat/page.jsx` (server component + client list). Ambil data lewat fetch internal ke `/api/transaksi` dengan cookie (setelah Task 0.4 aman) atau langsung `pool.query` + `getSessionUser` di server component (lebih murah, tanpa hop HTTP — pilih ini):
```js
// src/app/(main)/riwayat/page.jsx
import { cookies } from "next/headers";
import { verifyAuthToken } from "@/lib/auth-token";
import pool from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function RiwayatPage() {
  const user = verifyAuthToken((await cookies()).get("user_session")?.value);
  if (!user) return <p className="p-10">Silakan login.</p>;
  const [rows] = await pool.query(
    `SELECT t.kode_transaksi, t.status, t.metode, t.qty, dp.harga, dp.RAM, dp.ROM, dp.warna,
            COALESCE(p.jenis, p.nama) AS nama_produk, p.id_produk
       FROM transaksi t
       LEFT JOIN detail_produk dp ON dp.id_detail_produk = t.id_detail_produk
       LEFT JOIN produk p ON p.id_produk = dp.id_produk
      WHERE t.id_user = ?
      ORDER BY t.id_transaksi DESC LIMIT 50`, [user.id_user]
  );
  // render kartu: badge status (map kecil: Pending/Sukses/Dikirim/Batal), total = harga*qty, link `/products/<id>`
}
```
Status badge: satu objek `const STYLE = { pending: "bg-amber-100 text-amber-800", ... }` — jangan bikin komponen baru.
**Verifikasi:** login → `/riwayat` menampilkan baris sesuai `SELECT ... WHERE id_user=<sesi>`; user lain tidak melihatnya.
Commit: `feat(web): halaman riwayat pesanan`

---

## 7. Fase 3 — Profil + alamat

### Task 3.1 — Halaman `/profil`
**File baru:** `src/app/(main)/profil/page.jsx` (client). Pakai API yang sudah ada: `GET /api/profile`, `PUT /api/profile`, `POST /api/profile/photo` (multipart). Form: username, email, no_hp, foto. Jangan bikin endpoint baru. Prefill dari `GET /api/profile` (`{ user }`). Setelah `PUT` sukses, tidak perlu refresh cookie (cookie baru diset server di route itu — pastikan `signAuthToken` dipakai, Task 0.2).
**Verifikasi:** ubah no_hp → `curl -s /api/profile -H "Authorization: Bearer $TOKEN"` menampilkan nilai baru; reload halaman nilai tetap.
Commit: `feat(web): halaman profil`

### Task 3.2 — Halaman `/alamat`
**File baru:** `src/app/(main)/alamat/page.jsx` — CRUD memakai `/api/alamat` dari Task 2.1. Satu kartu per alamat, tombol "Jadikan utama" → `PUT /api/alamat/[id]` (kolom utama mengikuti skema aktual; kalau tidak ada kolom `utama`, simpan pilihan utama di `store_settings`? **jangan** — YAGNI: cukup urutkan `id_alamat DESC` dan pakai yang terbaru sebagai default checkout).
**Verifikasi:** tambah alamat → muncul di `/alamat` dan otomatis terpilih di `/checkout`.
Commit: `feat(web): halaman kelola alamat`

---

## 8. Fase 4 — Wishlist

### Task 4.1 — API wishlist
**File baru:** `src/app/api/wishlist/route.js`: `GET` (join produk → `id_produk, nama, jenis, harga termurah, image`), `POST { id_produk }` (INSERT IGNORE), `DELETE ?id_produk=`. Semua berbasis `getSessionUser`. Tabel `wishlist` sudah dibuat Task 0.5.
**Verifikasi:** `curl -X POST .../api/wishlist -d '{"id_produk":1}'` → 200; `GET` mengembalikan 1 item; `DELETE` → kosong.
Commit: `feat(web): API wishlist`

### Task 4.2 — Halaman `/wishlist` + tombol hati
**File baru:** `src/app/(main)/wishlist/page.jsx` (grid memakai `ProductCard` yang sudah ada — jangan buat kartu baru). Tombol hati di `src/app/(main)/products/[slug]/ProductDetailContent.jsx` (tambah 1 tombol, jangan ubah layout lain) memanggil POST/DELETE.
**Verifikasi:** tambah dari detail → muncul di `/wishlist`; hapus → hilang; setelah login akun sama di browser lain → tetap ada.
Commit: `feat(web): halaman wishlist`

---

## 9. Fase 5 — Artikel, promo/voucher, notifikasi + performa

### Task 5.1 — Halaman `/artikel` + `/artikel/[id]`
API sudah ada: `GET /api/artikel` (list), `GET /api/artikel/image/[id]`. Halaman list: server component dengan `pool.query` langsung (lebih cepat dari fetch internal) + `export const revalidate = 120`. Detail: `src/app/api/artikel` mungkin belum punya endpoint per-id — cek dulu; kalau belum ada, tambah `src/app/api/artikel/[id]/route.js` (SELECT by id).
**Verifikasi:** `/artikel` menampilkan N artikel = `SELECT COUNT(*) FROM artikel`; buka satu kartu → konten lengkap.
Commit: `feat(web): halaman artikel`

### Task 5.2 — Halaman promo/voucher `/promo`
Pakai `GET /api/voucher` (perlu `kode`; untuk daftar promo tambahkan mode `?all=1` yang mengembalikan voucher aktif **tanpa** bocorkan kolom sensitif). Kartu promo + tombol salin kode (`navigator.clipboard.writeText`) → simpan kode di `sessionStorage` untuk dipakai checkout.
**Verifikasi:** `/promo` menampilkan voucher aktif; kode tersalin; checkout menerima kode itu tanpa error 400.
Commit: `feat(web): halaman promo & voucher`

### Task 5.3 — Halaman `/notifikasi`
Pakai `GET /api/notifications` + `POST /api/notifications/read` (sudah ada, sudah berbasis sesi). Badge jumlah belum dibaca di `src/components/main/navbar.jsx` — tambah satu ikon + angka, jangan ubah struktur nav.
**Verifikasi:** tandai sudah dibaca → badge turun; refresh tetap 0.
Commit: `feat(web): halaman notifikasi user + badge navbar`

### Task 5.4 — Performa: list produk tidak duplikat
**Ubah `src/app/api/product/route.js`** — ambil satu varian termurah per produk (bukan semua varian):
```sql
LEFT JOIN detail_produk d ON d.id_detail_produk = (
  SELECT d2.id_detail_produk FROM detail_produk d2
   WHERE d2.id_produk = p.id_produk
   ORDER BY d2.harga ASC LIMIT 1
)
```
Tambahkan header cache CDN:
```js
return NextResponse.json(formattedRows, {
  status: 200,
  headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
});
```
**Verifikasi:**
```bash
curl -s http://localhost:3000/api/product | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const a=JSON.parse(d);const ids=a.map(x=>x.id_produk);console.log("rows",a.length,"unique",new Set(ids).size)})'
# expected: rows == unique
```
Commit: `perf(web): satu baris per produk + cache CDN di /api/product`

### Task 5.5 — Performa: home tanpa tinggi mati
**Ubah `src/app/(main)/page.jsx:25`** → hapus wrapper tinggi tetap, ganti `<div className="relative">` (tanpa h). Hero + Content sudah mengatur tinggi sendiri. Kalau `HeroParallax` butuh tinggi, set di komponennya sendiri (`min-h-[120vh]`), bukan di page.
**Verifikasi:** `npm run build` sukses; buka `/` → tidak ada ruang kosong raksasa di bawah footer; `document.body.scrollHeight` wajar (< 8000px). Cek juga tidak ada elemen yang terpotong (hero, carousel artikel, footer).
Commit: `perf(web): buang tinggi layout mati di home`

### Task 5.6 — Performa: gambar & bundle
1. `src/app/(main)/products/page.jsx:33` — berhenti bikin data-URI base64; pakai `image: item.gambar` (endpoint `/api/product/image/:id` sudah dikirim API) dan render dengan `<Image src={...} width={400} height={533} sizes="(max-width: 768px) 50vw, 20vw" />` di `src/components/products/product-card.jsx` (ganti `motion.img` → `<motion.div>` + `<Image>` di dalamnya; `layoutId` tetap di wrapper supaya animasi modal tidak rusak).
2. `src/app/(main)/cart/page.jsx`, `src/components/ui/media-modal.jsx`, `src/components/ui/carousel.jsx` → ganti `<img>` jadi `next/image` bila src berupa path/URL biasa; kalau base64 (data URI) biarkan `<img>` + komentar `{/* eslint-disable-next-line @next/next/no-img-element */}`.
3. `src/components/main/content.jsx` — dynamic import komponen berat:
```jsx
import dynamic from "next/dynamic";
const FramerDraggableCarousel = dynamic(() => import("../ui/carousel"), { ssr: false });
```
4. Cek hasil: `npm run build` → catat ukuran First Load JS halaman `/` sebelum vs sesudah di tabel build.

**Verifikasi:** `npm run build 2>&1 | grep -E "First Load JS|○|ƒ" | head -20` → ukuran `/` turun atau tidak naik; gambar produk ter-load dari `/api/product/image/<id>` (bukan `data:image`).
Commit: `perf(web): hilangkan base64 di list produk, next/image, dynamic import`

### Task 5.7 — Hapus sampah root
Hapus `n.html`, `_tmp_sync_check.js`, folder `trash/` **setelah** memastikan tidak dirujuk: `grep -rn "trash/\|_tmp_sync_check" src` → kosong. Pindahkan ke `.gitignore` bila ingin disimpan.
Commit: `chore(web): hapus file sampah di root`

---

## 10. Tests / validation (gate tiap fase)

Tidak ada framework test (keputusan user). Gate yang dipakai, urut:

```bash
cd /d/Coding/next/versephone-lanjutan/verse-web
npm run lint 2>&1 | tail -3          # target: 0 error (warning lama boleh)
npm run build 2>&1 | tail -8         # target: "✓ Compiled successfully", exit 0
node scripts/verify-session.mjs      # target: "OK session token" (setelah Task 0.2)
```

Smoke manual per fase (jalankan `npm run dev`, lalu cek):

| Fase | Halaman/command | Hasil yang diharapkan |
|---|---|---|
| 0 | `/`, `/dashboard`, `curl /api/cart` | 200, 307 ke `/login`, 401 |
| 0 | 6x login gagal | 401×5 lalu 429 |
| 1 | `/cart` (tamu → login) | isi keranjang pindah ke DB, tampil sama |
| 2 | `/checkout`, `/riwayat` | transaksi `Pending` muncul di riwayat & DB |
| 3 | `/profil`, `/alamat` | data persist setelah reload, alamat terpilih di checkout |
| 4 | `/wishlist` | item persist lintas browser (login sama) |
| 5 | `/artikel`, `/promo`, `/notifikasi`, `/products` | list tidak duplikat, badge notif akurat |

Definisi selesai satu task: gate lint+build hijau, smoke baris tabel di atas lolos, 1 commit.

---

## 11. Risks, tradeoffs, open questions

**Risiko teknis**
1. **Sesi lama invalid** setelah Task 0.2 (cookie JSON tidak lolos verifikasi). Semua user harus login ulang sekali. Mitigasi opsional (tidak dipilih user): fallback 7 hari yang mem-parse JSON lama lalu langsung menukarnya jadi token.
2. **`proxy.js` + `node:crypto`**: Next 16 proxy jalan di Node runtime, tapi kalau build/deploy Vercel mengeluh edge, pakai varian WebCrypto (`crypto.subtle`) hanya untuk proxy.
3. **`harga` produk**: `products/page.jsx:31` mengalikan `harga * 1000000`. Sebelum menampilkan harga di cart/checkout/riwayat, verifikasi satuan DB sekali (`SELECT harga FROM detail_produk LIMIT 5`) — jangan ikut-ikutan `*1000000` di kode baru.
4. **`content.jsx` pakai `item.konten.substring(...)`** — crash kalau `konten` NULL di DB. Perbaiki 1 baris jadi `String(item.konten || "").substring(0,100)` saat menyentuh file itu.
5. **`/api/payment` multipart & JSON**: perilakunya sudah dipakai mobile — jangan ubah kontraknya. Perubahan hanya di sisi pemanggil web.
6. **`alamat_user` skema belum terbaca** dari repo; Task 2.1 langkah 0 wajib `SHOW CREATE TABLE` sebelum menulis SQL.
7. **Cache CDN** `s-maxage=300` di `/api/product` membuat produk baru admin muncul telat ≤5 menit. Kalau tidak diinginkan, turunkan ke 60 atau panggil `revalidateTag`.
8. **Base64 gambar** masih dipakai satu endpoint (`src/app/api/product/image/[id]`) — biarkan; refactor ke object storage di luar cakupan.
9. **Lint 8 error** ada di komponen UI yang dipakai (dialog, carousel) — perbaikannya kecil tapi menyentuh file lama; kalau waktu mepet, boleh ditunda ke akhir Fase 0 (jangan biarkan gate merah saat mulai Fase 1).

**Tradeoff yang diambil**
- Keranjang DB + fallback localStorage untuk tamu = dua sumber data. Alternatifnya keranjang khusus-login saja (lebih simpel, tapi tamu tidak bisa belanja) — ditolak.
- Rate limit berbasis tabel MySQL (bukan Upstash) = 1 query ekstra per percobaan login; cukup untuk traffic toko, tanpa dependency baru.
- CSP ditunda: butuh nonce untuk inline script Next + `snap.js` Midtrans; dikerjakan terpisah setelah fitur stabil, bukan di tengah migrasi sesi.

**Pertanyaan terbuka (jawab sebelum fase terkait)**
1. Fase 2: ongkir dihitung bagaimana? (flat per pulau / input manual / integrasi kurir?) Sekarang kode mobile punya `shipping_cost` dari input.
2. Fase 2: metode pembayaran mana yang wajib tampil di web? (Midtrans Snap lengkap, atau transfer manual seperti halaman `payment` sekarang?)
3. Fase 3: alamat perlu peta (seperti mobile `pilih-lokasi-peta`) atau cukup form teks?
4. Fase 5: notifikasi push web (endpoint `/api/push/register` sudah ada) ikut dipasang, atau cukup daftar in-app?
5. Mobile butuh halaman `/compare` dan support-chat AI — masuk cakupan fase lanjutan atau dilewati?

---

## 13. Status eksekusi (diperbarui 2026-12-17)

Sudah dikerjakan & di-commit (`git log --oneline`):
- sec: cookie sesi token HMAC, rate limit login/register/reset, IDOR transaksi/voucher ditutup, security header, CSP nonce.
- fondasi: token brand #2196F3, `Reveal` scroll wrapper, lint 0 error, build hijau.
- fitur: `/api/cart` + `/cart` berbasis DB, `/checkout`, `/riwayat` + detail pesanan, `/profil` + upload foto, `/alamat`, `/api/wishlist` + `/wishlist`, `/artikel` + `/artikel/[id]`, `/notifikasi` + badge navbar, `/promo` + voucher di checkout, `/lupa-password` OTP, badge keranjang.
- perf: list produk tidak duplikat + cache CDN, home tanpa tinggi mati, next/image, dynamic import, sampah root dihapus.

Tambahan terbaru (belum di-commit):
- Multi-item: tabel `order_item` (migrasi `scripts/migrate-web.mjs`), `/api/payment` menyimpan semua item + cek/kurangi stok per varian, `/riwayat` & `/riwayat/[kode]` menampilkan semua item (fallback pesanan lama tetap jalan).
- CI: `.github/workflows/ci.yml` (lint + verify-session + build), `.env.example` lengkap, `scripts/verify-smoke.mjs` (`npm run verify:smoke`).
- Halaman artikel dibuat `force-dynamic` supaya build tidak butuh DB (CI aman).

Catatan sisa:
1. Jalankan `node scripts/migrate-web.mjs` saat MySQL hidup agar tabel `order_item` dibuat.
2. Deploy Vercel belum dilakukan (butuh akses akun/keys); CI sudah siap.
3. Opsional: admin UI Pengguna/Pengaturan/Audit (API sudah ada), push browser (service worker), review UI publik.
4. Kolom `warna` di DB berisi teks kotor ("Warna\tBlack, ...") — sudah dirapikan di API, idealnya data dibersihkan sekali di DB.

## 12. Urutan commit (ringkas)

```
sec(web): cookie sesi pakai token HMAC bertanda tangan
sec(web): rate limit pada login/register/forgot-password
sec(web): transaksi & voucher ambil identitas dari sesi, bukan query
sec(web): skema cart/wishlist/rate-limit + security header
feat(web): token brand biru + Reveal scroll wrapper
chore(web): betulkan 8 error react-hooks agar lint hijau
feat(web): API cart_item (GET/POST/PUT/DELETE)
feat(web): store cart web + merge keranjang tamu ke DB
feat(web): halaman cart baca/tulis DB, UI lama dipertahankan
feat(web): tombol tambah ke keranjang di detail produk
feat(web): API alamat user
feat(web): halaman checkout terhubung /api/payment
feat(web): halaman riwayat pesanan
feat(web): halaman profil
feat(web): halaman kelola alamat
feat(web): API wishlist
feat(web): halaman wishlist
feat(web): halaman artikel
feat(web): halaman promo & voucher
feat(web): halaman notifikasi user + badge navbar
perf(web): satu baris per produk + cache CDN di /api/product
perf(web): buang tinggi layout mati di home
perf(web): hilangkan base64 di list produk, next/image, dynamic import
chore(web): hapus file sampah di root
```

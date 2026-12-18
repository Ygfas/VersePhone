// Smoke check endpoint penting verse-web.
// Jalankan saat server hidup: node scripts/verify-smoke.mjs
// Override URL: SMOKE_BASE_URL=http://host:3000 node scripts/verify-smoke.mjs
const base = (process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

let gagal = 0;
function cek(label, ok, detail) {
  if (ok) console.log(`OK   ${label} ${detail ? `(${detail})` : ""}`);
  else {
    gagal += 1;
    console.error(`FAIL ${label} ${detail ? `(${detail})` : ""}`);
  }
}

async function get(path) {
  try {
    return await fetch(`${base}${path}`);
  } catch (e) {
    cek(path, false, e.message);
    return null;
  }
}

// Endpoint user-scoped wajib menolak tanpa sesi.
for (const path of ["/api/cart", "/api/wishlist", "/api/alamat"]) {
  const res = await get(path);
  if (res) cek(path, res.status === 401, `status ${res.status}`);
}

// Produk publik: 200 dan tidak duplikat per produk.
const prod = await get("/api/product");
if (prod) {
  if (prod.status !== 200) {
    cek("/api/product", false, `status ${prod.status}`);
  } else {
    const rows = await prod.json().catch(() => null);
    if (!Array.isArray(rows)) cek("/api/product", false, "bukan array");
    else {
      const unique = new Set(rows.map((r) => r.id_produk)).size;
      cek("/api/product", rows.length === unique, `${rows.length} baris, ${unique} produk unik`);
    }
  }
}

const home = await get("/");
if (home) cek("/", home.status === 200, `status ${home.status}`);

if (gagal > 0) {
  console.error(`\n${gagal} cek gagal.`);
  process.exit(1);
}
console.log("\nSemua smoke check lolos.");

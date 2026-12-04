// Smoke test dashboard admin tanpa menjalankan server Next.
// Menjalankan route handler asli (GET) terhadap MySQL lokal + uji validasi yang tidak mengubah data.
// Jalankan: npm run verify:api
process.loadEnvFile('.env');

const { NextRequest } = await import('next/server');
const { signAuthToken } = await import('@/lib/admin-auth');
const { default: pool } = await import('@/lib/db');
const mysql = await import('mysql2/promise');

const conn = await mysql.createConnection({
  host: process.env.MYSQL_HOST || 'localhost',
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'db_versephone',
  dateStrings: true,
});

const [[admin]] = await conn.query("SELECT id_user, username, email, role FROM `user` WHERE role='admin' LIMIT 1");
const [[trx]] = await conn.query('SELECT id_transaksi FROM transaksi ORDER BY id_transaksi DESC LIMIT 1');
const [[prod]] = await conn.query('SELECT id_produk FROM produk ORDER BY id_produk LIMIT 1');
const [[art]] = await conn.query('SELECT id_artikel FROM artikel ORDER BY id_artikel LIMIT 1');
await conn.end();

if (!admin) {
  console.error('Tidak ada akun admin di tabel user.');
  process.exit(1);
}

const H = { authorization: `Bearer ${signAuthToken(admin)}` };
const base = 'http://localhost:3000';

const cases = [
  ['overview', 'overview', '/api/dashboard/overview?period=30d'],
  ['stats', 'stats', '/api/dashboard/stats'],
  ['sales-chart', 'sales-chart', '/api/dashboard/sales-chart?days=14'],
  ['status-chart', 'status-chart', '/api/dashboard/status-chart'],
  ['produk-chart', 'produk-chart', '/api/dashboard/produk-chart'],
  ['invoice list', 'invoice', '/api/dashboard/invoice?limit=5'],
  ['invoice detail', 'invoice/[id]', `/api/dashboard/invoice/${trx?.id_transaksi}`, { id: String(trx?.id_transaksi) }],
  ['produk list', 'produk', '/api/dashboard/produk?limit=5'],
  ['produk detail', 'produk/[id]', `/api/dashboard/produk/${prod?.id_produk}`, { id: String(prod?.id_produk) }],
  ['artikel list', 'artikel', '/api/dashboard/artikel?limit=5'],
  ['artikel detail', 'artikel/[id]', `/api/dashboard/artikel/${art?.id_artikel}`, { id: String(art?.id_artikel) }],
  ['laporan', 'laporan', '/api/dashboard/laporan?range=30d'],
  ['users', 'users', '/api/dashboard/users?limit=5'],
  ['notifikasi', 'notifications', '/api/dashboard/notifications'],
  ['audit', 'audit', '/api/dashboard/audit?limit=5'],
  ['settings', 'settings', '/api/dashboard/settings'],
  ['payment-review', 'payment-review', '/api/dashboard/payment-review'],
];

let pass = 0;
const fails = [];
for (const [label, mod, url, params] of cases) {
  try {
    const m = await import(`@/app/api/dashboard/${mod}/route.js`);
    const ctx = params ? { params: Promise.resolve(params) } : undefined;
    const res = await m.GET(new NextRequest(base + url, { headers: H }), ctx);
    const body = await res.json();
    if (res.status !== 200) {
      fails.push(`${label} HTTP ${res.status}: ${body?.error || JSON.stringify(body).slice(0, 140)}`);
      continue;
    }
    const shape = Array.isArray(body)
      ? `array[${body.length}]`
      : Object.entries(body)
          .map(([k, v]) => (Array.isArray(v) ? `${k}[${v.length}]` : v && typeof v === 'object' ? `${k}{${Object.keys(v).length}}` : `${k}=${String(v).slice(0, 18)}`))
          .slice(0, 5)
          .join(' ');
    console.log(`OK    ${label.padEnd(15)} ${shape}`);
    pass++;
  } catch (e) {
    fails.push(`${label} ${e.name}: ${String(e.message).slice(0, 220)}`);
  }
}

// Uji validasi (harus ditolak, tanpa mengubah data)
const neg = [];
const reviewMod = await import('@/app/api/dashboard/payment-review/route.js');
neg.push(['review: order tak dikenal', 404, await reviewMod.PATCH(new NextRequest(base + '/api/dashboard/payment-review', { method: 'PATCH', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ order_id: '__NOPE__', action: 'approve' }) }))]);

const invMod = await import('@/app/api/dashboard/invoice/[id]/route.js');
const invRes = await invMod.PATCH(
  new NextRequest(base + `/api/dashboard/invoice/${trx?.id_transaksi}`, { method: 'PATCH', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'Pending' }) }),
  { params: Promise.resolve({ id: String(trx?.id_transaksi) }) }
);
neg.push(['invoice: transisi tidak sah', 400, invRes]);

const proofMod = await import('@/app/api/payment/proof/route.js');
const fd = new FormData();
fd.set('order_id', '__NOPE__');
neg.push(['proof: tanpa file', 400, await proofMod.POST(new NextRequest(base + '/api/payment/proof', { method: 'POST', headers: H, body: fd }))]);

const noAuth = await (await (await import('@/app/api/dashboard/overview/route.js')).GET(new NextRequest(base + '/api/dashboard/overview'))).status;
neg.push(['tanpa token', 401, { status: noAuth }]);

console.log(`\n${pass}/${cases.length} endpoint GET OK`);
for (const f of fails) console.log('FAIL  ' + f);

let negOk = 0;
console.log('');
for (const [label, expected, res] of neg) {
  const got = res.status;
  const ok = got === expected;
  if (ok) negOk++;
  let msg = '';
  if (!ok) {
    try {
      msg = (await res.json()).error || '';
    } catch {}
  }
  console.log(`${ok ? 'OK   ' : 'FAIL '} ${label.padEnd(28)} harap ${expected}, dapat ${got} ${msg}`);
}

const review = await (await reviewMod.GET(new NextRequest(base + '/api/dashboard/payment-review', { headers: H }))).json();
console.log(`\nAntrean review pembayaran: ${review.count} item`);

const total = pass + negOk;
const expectedTotal = cases.length + neg.length;
console.log(`\nHASIL: ${total}/${expectedTotal} pemeriksaan lulus`);

await pool.end();
process.exit(total === expectedTotal ? 0 : 1);

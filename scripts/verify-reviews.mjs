import mysql from "mysql2/promise";
import crypto from "crypto";

const env = (k, d = "") => (process.env[k] || d).trim();
const secret =
  process.env.AUTH_SECRET ||
  process.env.JWT_SECRET ||
  `${env("MYSQL_DATABASE", "db_versephone")}:${env("MIDTRANS_SERVER_KEY", "verse-local-secret")}`;
const b64 = (s) =>
  Buffer.from(s).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");

function tokenFor(user) {
  const payload = {
    id_user: user.id_user,
    username: user.username,
    email: user.email,
    role: user.role,
    exp: Date.now() + 60 * 60 * 1000,
  };
  const body = b64(JSON.stringify(payload));
  const sig = b64(crypto.createHmac("sha256", secret).update(body).digest());
  return `${body}.${sig}`;
}

const pool = mysql.createPool({
  host: env("MYSQL_HOST"),
  user: env("MYSQL_USER"),
  password: env("MYSQL_PASSWORD"),
  database: env("MYSQL_DATABASE"),
});
const [users] = await pool.query("SELECT id_user, username, email, role FROM user LIMIT 1");
if (users.length === 0) throw new Error("Tidak ada user untuk tes.");
const user = users[0];
const auth = { Authorization: `Bearer ${tokenFor(user)}`, "Content-Type": "application/json" };
const api = "http://127.0.0.1:3000";

// 0. Tanpa login harus 401
const tanpa = await fetch(`${api}/api/reviews/product`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ id_produk: 1, rating: 5 }),
});
console.log("0. POST tanpa token:", tanpa.status, tanpa.status === 401 ? "OK" : "GAGAL");

// 1. Ulasan produk
const postProduk = await fetch(`${api}/api/reviews/product`, {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ id_produk: 1, rating: 5, komentar: "Tes ulasan produk" }),
});
console.log("1. POST ulasan produk:", postProduk.status, await postProduk.json());

const getProduk = await fetch(`${api}/api/reviews/product?id=1`, { headers: auth });
const dataProduk = await getProduk.json();
console.log("2. GET ulasan produk:", getProduk.status, "avg:", dataProduk.summary?.average, "count:", dataProduk.summary?.count, "mine:", !!dataProduk.mine);

// 3. Ulasan aplikasi
const postApp = await fetch(`${api}/api/reviews/app`, {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ rating: 4, komentar: "Tes ulasan aplikasi" }),
});
console.log("3. POST ulasan aplikasi:", postApp.status, await postApp.json());

const getApp = await fetch(`${api}/api/reviews/app`, { headers: auth });
const dataApp = await getApp.json();
console.log("4. GET ulasan aplikasi:", getApp.status, "avg:", dataApp.summary?.average, "count:", dataApp.summary?.count, "mine:", !!dataApp.mine);

// 5. Bersihkan data uji
await pool.query("DELETE FROM review_produk WHERE id_user = ?", [user.id_user]);
await pool.query("DELETE FROM review_aplikasi WHERE id_user = ?", [user.id_user]);
const [sisaProduk] = await pool.query("SELECT COUNT(*) c FROM review_produk WHERE id_user = ?", [user.id_user]);
const [sisaApp] = await pool.query("SELECT COUNT(*) c FROM review_aplikasi WHERE id_user = ?", [user.id_user]);
console.log("5. CLEANUP:", sisaProduk[0].c === 0 && sisaApp[0].c === 0 ? "OK" : "GAGAL");

await pool.end();

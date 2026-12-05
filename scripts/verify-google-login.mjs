import mysql from "mysql2/promise";
import crypto from "crypto";

const env = (k, d = "") => (process.env[k] || d).trim();
const pool = mysql.createPool({
  host: env("MYSQL_HOST"),
  user: env("MYSQL_USER"),
  password: env("MYSQL_PASSWORD"),
  database: env("MYSQL_DATABASE"),
});

const stamp = Date.now();
const email = `verify-google-${stamp}@example.com`;
const username = `verifgoogle${stamp % 100000}`;

// 1. INSERT yang sama persis dengan route /api/auth/google
const [ins] = await pool.query(
  "INSERT INTO user (username, password, no_hp, email, role) VALUES (?, ?, ?, ?, ?)",
  [username, "", "", email, "user"]
);
const [rows] = await pool.query(
  "SELECT id_user, username, email, role FROM user WHERE email = ?",
  [email]
);
console.log("1. INSERT OK:", rows[0]);

// 2. Token HMAC dengan resep signAuthToken (lib/admin-auth.js)
const secret =
  process.env.AUTH_SECRET ||
  process.env.JWT_SECRET ||
  `${env("MYSQL_DATABASE", "db_versephone")}:${env("MIDTRANS_SERVER_KEY", "verse-local-secret")}`;
const b64 = (s) => Buffer.from(s).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const u = rows[0];
const payload = {
  id_user: u.id_user,
  username: u.username,
  email: u.email,
  role: u.role,
  exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
};
const body = b64(JSON.stringify(payload));
const sig = b64(crypto.createHmac("sha256", secret).update(body).digest());
const token = `${body}.${sig}`;

// 3. Token harus diterima /api/auth/session (dipakai checkSession di app)
const res = await fetch("http://127.0.0.1:3000/api/auth/session", {
  headers: { Authorization: `Bearer ${token}` },
});
console.log("2. SESSION:", res.status, await res.json());

// 4. Bersihkan user uji
await pool.query("DELETE FROM user WHERE id_user = ?", [u.id_user]);
const [gone] = await pool.query("SELECT id_user FROM user WHERE email = ?", [email]);
console.log("3. CLEANUP:", gone.length === 0 ? "OK" : "GAGAL");
await pool.end();

// Cek cepat helper sesi: token sah lolos, token dipalsukan/JSON polos ditolak.
// Jalankan: node scripts/verify-session.mjs
import { signAuthToken, verifyAuthToken } from "../src/lib/auth-token.js";

const token = signAuthToken({ id_user: 1, username: "a", email: "a@b.c", role: "user" });
console.assert(verifyAuthToken(token)?.id_user === 1, "token valid harus lolos");
console.assert(verifyAuthToken(token.slice(0, -2) + "xy") === null, "tanda tangan dipalsukan harus ditolak");
console.assert(verifyAuthToken('{"id_user":1,"role":"admin"}') === null, "JSON polos harus ditolak");
console.assert(verifyAuthToken(signAuthToken({ id_user: 2, role: "admin" }, -1)) === null, "token kedaluwarsa harus ditolak");
console.log("OK session token");

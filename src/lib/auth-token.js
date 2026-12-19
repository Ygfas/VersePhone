import crypto from "crypto";

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getSecret() {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  // Di produksi jangan pernah jatuh ke secret turunan env lain (bisa ditebak).
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET wajib di-set di produksi.");
  }
  return `${process.env.MYSQL_DATABASE || "db_versephone"}:${process.env.MIDTRANS_SERVER_KEY || "verse-local-secret"}`;
}

function b64u(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function unb64u(input) {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString("utf8");
}

// Token sesi dipakai dua sisi: Bearer (mobile) dan cookie httpOnly (web).
export function signAuthToken(user, ttlMs = TOKEN_TTL_MS) {
  const payload = {
    id_user: user.id_user,
    username: user.username,
    email: user.email,
    role: String(user.role || "user").toLowerCase(),
    // Versi token: dinaikkan saat logout / reset password supaya token lama mati.
    tv: Number(user?.tv ?? user?.token_version ?? 0),
    exp: Date.now() + ttlMs,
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

  const expectedEncoded = b64u(
    crypto.createHmac("sha256", getSecret()).update(encodedPayload).digest()
  );
  const a = Buffer.from(encodedSig);
  const b = Buffer.from(expectedEncoded);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(unb64u(encodedPayload));
    if (!payload || !payload.id_user || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return {
      id_user: payload.id_user,
      username: payload.username,
      email: payload.email,
      role: String(payload.role || "user").toLowerCase(),
      tv: Number(payload.tv || 0),
    };
  } catch {
    return null;
  }
}

// Opsi cookie sesi web; umurnya disamakan dengan TTL token.
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: Math.floor(TOKEN_TTL_MS / 1000),
    path: "/",
  };
}

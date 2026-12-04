import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getSecret() {
  return (
    process.env.AUTH_SECRET ||
    process.env.JWT_SECRET ||
    `${process.env.MYSQL_DATABASE || "db_versephone"}:${process.env.MIDTRANS_SERVER_KEY || "verse-local-secret"}`
  );
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input) {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/") + pad;
  return Buffer.from(normalized, "base64").toString("utf8");
}

export function signAuthToken(user) {
  const payload = {
    id_user: user.id_user,
    username: user.username,
    email: user.email,
    role: String(user.role || "user").toLowerCase(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encodedPayload)
    .digest();
  return `${encodedPayload}.${base64UrlEncode(sig)}`;
}

export function verifyAuthToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encodedPayload)
    .digest();
  const expectedEncoded = base64UrlEncode(expectedSig);

  const a = Buffer.from(encodedSig);
  const b = Buffer.from(expectedEncoded);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (!payload || !payload.id_user || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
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

export async function getSessionUser(req) {
  if (req) {
    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const verified = verifyAuthToken(token);
      if (verified) return verified;
    }
  }

  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get("user_session")?.value;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.id_user) return null;
    return {
      id_user: parsed.id_user,
      username: parsed.username,
      email: parsed.email,
      role: String(parsed.role || "user").toLowerCase(),
    };
  } catch {
    return null;
  }
}

export async function requireAdmin(req) {
  const user = await getSessionUser(req);
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Sesi login berakhir atau belum masuk. Silakan login kembali." },
        { status: 401 }
      ),
    };
  }
  if (user.role !== "admin") {
    return {
      error: NextResponse.json(
        { error: "Akses ditolak. Fitur ini khusus untuk admin toko." },
        { status: 403 }
      ),
    };
  }
  return { user };
}

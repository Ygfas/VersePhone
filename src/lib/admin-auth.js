import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { signAuthToken, verifyAuthToken } from "@/lib/auth-token";
import pool from "@/lib/db";

// Helper token tetap diekspor dari sini supaya pemanggil lama tidak berubah.
export { signAuthToken, verifyAuthToken };

// Token hanya sah kalau versinya sama dengan token_version di tabel user.
// Gagal query (kolom belum dimigrasi / DB down) -> tetap percaya tanda tangan
// token supaya sesi tidak mati massal saat gangguan.
// ponytail: 1 query DB per request terautentikasi; cache singkat kalau perlu.
async function versiTokenCocok(session) {
  if (!session) return null;
  try {
    const [rows] = await pool.query(
      "SELECT token_version FROM `user` WHERE id_user = ? LIMIT 1",
      [session.id_user]
    );
    if (rows.length === 0) return null;
    if (Number(rows[0].token_version || 0) !== Number(session.tv || 0)) return null;
    return session;
  } catch {
    return session;
  }
}

export async function getSessionUser(req) {
  if (req) {
    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const verified = verifyAuthToken(token);
      if (verified) {
        const sah = await versiTokenCocok(verified);
        if (sah) return sah;
      }
    }
  }

  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get("user_session")?.value;
    if (!raw) return null;
    // Cookie sesi web berisi token bertanda tangan, bukan JSON polos lagi.
    const verified = verifyAuthToken(raw);
    return verified ? versiTokenCocok(verified) : null;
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

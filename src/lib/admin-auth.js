import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { signAuthToken, verifyAuthToken } from "@/lib/auth-token";

// Helper token tetap diekspor dari sini supaya pemanggil lama tidak berubah.
export { signAuthToken, verifyAuthToken };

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
    // Cookie sesi web berisi token bertanda tangan, bukan JSON polos lagi.
    return verifyAuthToken(raw);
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

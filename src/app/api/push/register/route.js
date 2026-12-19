import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";

export const dynamic = "force-dynamic";

// Dipanggil app setelah dapat ExpoPushToken. Boleh tanpa login (token per HP),
// id_user diisi kalau sedang login supaya bisa ditarget nanti.
export async function POST(req) {
  try {
    const body = await req.json();
    const token = String(body.token || "").trim();

    if (!/^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)) {
      return NextResponse.json({ error: "Token push tidak valid." }, { status: 400 });
    }

    await ensureAdminTables();
    const user = await getSessionUser(req);

    await pool.query(
      `INSERT INTO push_tokens (token, id_user, platform, updated_at)
       VALUES (?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE id_user = COALESCE(VALUES(id_user), id_user),
                               platform = VALUES(platform),
                               updated_at = NOW()`,
      [token, user?.id_user ?? null, body.platform === "ios" ? "ios" : "android"]
    );

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("POST /api/push/register Error:", e.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

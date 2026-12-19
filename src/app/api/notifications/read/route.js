import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";
import { jakartaNowSql } from "@/lib/payment-sync";

export const dynamic = "force-dynamic";

/** POST /api/notifications/read  Body: { keys: string[] } */
export async function POST(req) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    await ensureAdminTables();
    const body = await req.json();
    const keys = Array.isArray(body.keys)
      ? body.keys.map((k) => String(k || "").trim()).filter(Boolean).slice(0, 200)
      : [];

    if (keys.length === 0) {
      return NextResponse.json({ success: true, marked: 0 });
    }

    const values = keys.map((k) => [user.id_user, k.slice(0, 120), jakartaNowSql()]);
    await pool.query(
      "INSERT IGNORE INTO user_notification_reads (id_user, notif_key, read_at) VALUES ?",
      [values]
    );

    return NextResponse.json({ success: true, marked: keys.length });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

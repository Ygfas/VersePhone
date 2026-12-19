import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables, logAdminAudit } from "@/lib/db-init";
import { jakartaNowSql } from "@/lib/payment-sync";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await ensureAdminTables();
    const [rows] = await pool.query("SELECT * FROM store_settings WHERE id = 1 LIMIT 1");
    return NextResponse.json(rows[0] || null);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function PUT(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await ensureAdminTables();
    const body = await req.json();
    const store_name = String(body.store_name || "").trim();
    const store_address = String(body.store_address || "").trim();
    const store_phone = String(body.store_phone || "").trim();
    const receipt_footer = String(body.receipt_footer || "").trim();
    const receipt_width_mm = Number(body.receipt_width_mm) === 80 ? 80 : 58;
    const tax_percent = Math.min(100, Math.max(0, Number(body.tax_percent) || 0));

    if (store_name.length < 2) {
      return NextResponse.json({ error: "Nama toko minimal 2 karakter." }, { status: 400 });
    }

    await pool.query(
      `UPDATE store_settings
       SET store_name = ?, store_address = ?, store_phone = ?, receipt_footer = ?,
           receipt_width_mm = ?, tax_percent = ?, updated_at = ?
       WHERE id = 1`,
      [store_name, store_address, store_phone, receipt_footer, receipt_width_mm, tax_percent, jakartaNowSql()]
    );

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "UPDATE_SETTINGS",
      entity: "store_settings",
      entityId: "1",
      detail: `${store_name} (${receipt_width_mm}mm)`,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

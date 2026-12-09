import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables, logAdminAudit } from "@/lib/db-init";
import { serializeVoucher, validasiVoucherInput } from "@/lib/voucher";
import { escapeLike } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";


export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const filter = searchParams.get("status") || "semua";

  try {
    await ensureAdminTables();
    let sql = `SELECT id_voucher, kode, tipe, nilai, min_belanja, maks_diskon, mulai, berakhir,
                      kuota, terpakai, reset_harian, aktif, created_at, updated_at
               FROM voucher`;
    const params = [];
    if (q) {
      sql += " WHERE kode LIKE ? ESCAPE '\\\\'";
      params.push(`%${escapeLike(q.toUpperCase())}%`);
    }
    sql += " ORDER BY id_voucher DESC";

    const [rows] = await pool.query(sql, params);
    const items = rows.map(serializeVoucher).filter((v) => filter === "semua" || v.status === filter);
    return NextResponse.json({ items, total: items.length });
  } catch (error) {
    console.error("GET /api/dashboard/voucher:", error.message);
    return NextResponse.json({ error: "Gagal memuat voucher." }, { status: 500 });
  }
}

export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const connection = await pool.getConnection();
  try {
    await ensureAdminTables();
    const body = await req.json();
    const hasil = validasiVoucherInput(body);
    if (hasil.error) {
      return NextResponse.json({ error: hasil.error }, { status: 400 });
    }
    const { data } = hasil;
    const now = new Date();

    const [dup] = await connection.query("SELECT id_voucher FROM voucher WHERE kode = ? LIMIT 1", [
      data.kode,
    ]);
    if (dup.length > 0) {
      return NextResponse.json({ error: `Kode ${data.kode} sudah dipakai.` }, { status: 409 });
    }

    const [result] = await connection.query(
      `INSERT INTO voucher
        (kode, tipe, nilai, min_belanja, maks_diskon, mulai, berakhir, kuota, terpakai, reset_harian, aktif, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      [
        data.kode,
        data.tipe,
        data.nilai,
        data.minBelanja,
        data.maksDiskon,
        data.mulai,
        data.berakhir,
        data.kuota,
        data.resetHarian ? 1 : 0,
        data.aktif ? 1 : 0,
        now,
        now,
      ]
    );

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "CREATE_VOUCHER",
      entity: "voucher",
      entityId: result.insertId,
      detail: `${data.kode} ${data.tipe} ${data.nilai} s.d. ${data.berakhir}`,
    });

    return NextResponse.json({ success: true, id_voucher: result.insertId }, { status: 201 });
  } catch (error) {
    console.error("POST /api/dashboard/voucher:", error.message);
    return NextResponse.json({ error: error.message || "Gagal menyimpan voucher." }, { status: 500 });
  } finally {
    connection.release();
  }
}

import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables, logAdminAudit } from "@/lib/db-init";
import { serializeVoucher, validasiVoucherInput } from "@/lib/voucher";

export const dynamic = "force-dynamic";

export async function PATCH(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  const connection = await pool.getConnection();
  try {
    await ensureAdminTables();
    const [rows] = await connection.query("SELECT * FROM voucher WHERE id_voucher = ? LIMIT 1", [id]);
    if (rows.length === 0) {
      return NextResponse.json({ error: "Voucher tidak ditemukan." }, { status: 404 });
    }
    const existing = rows[0];
    const body = await req.json();
    const hasil = validasiVoucherInput(body, existing);
    if (hasil.error) {
      return NextResponse.json({ error: hasil.error }, { status: 400 });
    }
    const { data } = hasil;

    const [dup] = await connection.query(
      "SELECT id_voucher FROM voucher WHERE kode = ? AND id_voucher <> ? LIMIT 1",
      [data.kode, id]
    );
    if (dup.length > 0) {
      return NextResponse.json({ error: `Kode ${data.kode} sudah dipakai.` }, { status: 409 });
    }

    await connection.query(
      `UPDATE voucher SET kode = ?, tipe = ?, nilai = ?, min_belanja = ?, maks_diskon = ?,
              mulai = ?, berakhir = ?, kuota = ?, reset_harian = ?, aktif = ?, updated_at = ?
        WHERE id_voucher = ?`,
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
        new Date(),
        id,
      ]
    );

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "UPDATE_VOUCHER",
      entity: "voucher",
      entityId: id,
      detail: `${existing.kode} -> ${data.kode} (${data.aktif ? "aktif" : "nonaktif"})`,
    });

    const [updated] = await connection.query("SELECT * FROM voucher WHERE id_voucher = ?", [id]);
    return NextResponse.json({ success: true, voucher: serializeVoucher(updated[0]) });
  } catch (error) {
    console.error("PATCH /api/dashboard/voucher/[id]:", error.message);
    return NextResponse.json({ error: error.message || "Gagal memperbarui voucher." }, { status: 500 });
  } finally {
    connection.release();
  }
}

export async function DELETE(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  const connection = await pool.getConnection();
  try {
    await ensureAdminTables();
    const [rows] = await connection.query("SELECT kode FROM voucher WHERE id_voucher = ? LIMIT 1", [id]);
    if (rows.length === 0) {
      return NextResponse.json({ error: "Voucher tidak ditemukan." }, { status: 404 });
    }
    await connection.query("DELETE FROM voucher WHERE id_voucher = ?", [id]);
    await logAdminAudit(connection, {
      actor: auth.user,
      action: "DELETE_VOUCHER",
      entity: "voucher",
      entityId: id,
      detail: `Hapus voucher ${rows[0].kode}`,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Gagal menghapus voucher." }, { status: 500 });
  } finally {
    connection.release();
  }
}

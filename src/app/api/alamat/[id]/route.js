import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { withErrors } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export const PUT = withErrors(async (req, { params }) => {
  const session = await getSessionUser(req);
  if (!session) return NextResponse.json({ error: "Silakan login." }, { status: 401 });

  const { id } = await params;
  const idAlamat = Number(id);
  if (!idAlamat) return NextResponse.json({ error: "id_alamat wajib." }, { status: 400 });

  const body = await req.json().catch(() => ({}));

  const [[own]] = await pool.query(
    "SELECT id_alamat FROM alamat_user WHERE id_alamat = ? AND id_user = ? LIMIT 1",
    [idAlamat, session.id_user]
  );
  if (!own) return NextResponse.json({ error: "Alamat tidak ditemukan." }, { status: 404 });

  if (body.is_primary) {
    // Hanya satu alamat utama per user.
    await pool.query("UPDATE alamat_user SET is_primary = 0 WHERE id_user = ?", [session.id_user]);
  }

  await pool.query(
    `UPDATE alamat_user SET
       label_alamat = COALESCE(?, label_alamat),
       nama_penerima = COALESCE(?, nama_penerima),
       no_hp_penerima = COALESCE(?, no_hp_penerima),
       alamat_lengkap = COALESCE(?, alamat_lengkap),
       kota_kecamatan = COALESCE(?, kota_kecamatan),
       kode_pos = COALESCE(?, kode_pos),
       is_primary = COALESCE(?, is_primary)
     WHERE id_alamat = ? AND id_user = ?`,
    [
      body.label_alamat ?? null,
      body.nama_penerima ?? null,
      body.no_hp_penerima ?? null,
      body.alamat_lengkap ?? null,
      body.kota_kecamatan ?? null,
      body.kode_pos ?? null,
      body.is_primary ? 1 : null,
      idAlamat,
      session.id_user,
    ]
  );

  return NextResponse.json({ ok: true });
});

export const DELETE = withErrors(async (req, { params }) => {
  const session = await getSessionUser(req);
  if (!session) return NextResponse.json({ error: "Silakan login." }, { status: 401 });

  const { id } = await params;
  await pool.query("DELETE FROM alamat_user WHERE id_alamat = ? AND id_user = ?", [
    Number(id),
    session.id_user,
  ]);
  return NextResponse.json({ ok: true });
});

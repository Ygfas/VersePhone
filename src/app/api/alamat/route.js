import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";
import { withErrors } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export const GET = withErrors(async (req) => {
  const session = await getSessionUser(req);
  if (!session) return NextResponse.json({ error: "Silakan login." }, { status: 401 });

  const [rows] = await pool.query(
    "SELECT * FROM alamat_user WHERE id_user = ? ORDER BY is_primary DESC, id_alamat DESC",
    [session.id_user]
  );
  return NextResponse.json(rows);
});

export const POST = withErrors(async (req) => {
  const session = await getSessionUser(req);
  if (!session) return NextResponse.json({ error: "Silakan login." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const label = String(body.label_alamat || "Rumah").trim().slice(0, 50);
  const nama = String(body.nama_penerima || "").trim().slice(0, 100);
  const hp = String(body.no_hp_penerima || "").trim().slice(0, 20);
  const alamat = String(body.alamat_lengkap || "").trim();
  const kota = String(body.kota_kecamatan || "").trim().slice(0, 150);
  const kodepos = String(body.kode_pos || "").trim().slice(0, 10);

  if (!nama || !hp || !alamat) {
    return NextResponse.json(
      { error: "Nama penerima, no HP, dan alamat lengkap wajib diisi." },
      { status: 400 }
    );
  }

  // Alamat pertama otomatis jadi utama.
  const [[{ total }]] = await pool.query(
    "SELECT COUNT(*) AS total FROM alamat_user WHERE id_user = ?",
    [session.id_user]
  );
  const isPrimary = Number(total) === 0 ? 1 : body.is_primary ? 1 : 0;

  const [result] = await pool.query(
    `INSERT INTO alamat_user
       (id_user, label_alamat, nama_penerima, no_hp_penerima, alamat_lengkap, kota_kecamatan, kode_pos, is_primary)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [session.id_user, label, nama, hp, alamat, kota, kodepos, isPrimary]
  );

  return NextResponse.json({ id_alamat: result.insertId }, { status: 201 });
});

import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { ensureAdminTables } from "@/lib/db-init";
import { getSessionUser } from "@/lib/admin-auth";
import { todayJakarta, validateVoucher } from "@/lib/voucher";

export const dynamic = "force-dynamic";

// Dipakai aplikasi saat pembeli menekan "Pakai" di checkout. Diskon yang
// dikembalikan hanya informasi — /api/payment menghitung ulang saat order dibuat.
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const kode = searchParams.get("kode") || "";
  const subtotal = Number(searchParams.get("subtotal") || 0);
  const ongkir = Number(searchParams.get("ongkir") || 0);

  try {
    await ensureAdminTables();

    // Mode daftar untuk halaman /promo: hanya voucher yang benar-benar bisa
    // dipakai hari ini, tanpa kolom internal (id, terpakai) dan tanpa data user.
    if (searchParams.get("all") === "1") {
      const today = todayJakarta();
      const [rows] = await pool.query(
        `SELECT kode, tipe, nilai, min_belanja, maks_diskon, berakhir, reset_harian,
                kuota, terpakai
           FROM voucher
          WHERE aktif = 1
            AND (mulai IS NULL OR mulai <= ?)
            AND (berakhir IS NULL OR berakhir >= ?)
            AND (reset_harian = 1 OR kuota IS NULL OR terpakai < kuota)
          ORDER BY id_voucher DESC
          LIMIT 30`,
        [today, today]
      );

      return NextResponse.json({
        items: rows.map((v) => ({
          kode: v.kode,
          tipe: v.tipe,
          nilai: Number(v.nilai),
          min_belanja: Number(v.min_belanja || 0),
          maks_diskon: v.maks_diskon == null ? null : Number(v.maks_diskon),
          berakhir: v.berakhir,
          reset_harian: Boolean(Number(v.reset_harian)),
          sisa_kuota:
            Number(v.reset_harian) || v.kuota == null
              ? null
              : Math.max(0, Number(v.kuota) - Number(v.terpakai)),
        })),
      }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } });
    }

    const session = await getSessionUser(req);
    // Identitas selalu dari sesi (admin boleh pilih user lewat ?id_user=)
    const requested = Number(searchParams.get("id_user")) || null;
    const id_user = session?.role === "admin" ? requested : session?.id_user || null;
    const hasil = await validateVoucher(pool, { kode, subtotal, ongkir, id_user });
    if (!hasil.ok) {
      return NextResponse.json({ valid: false, error: hasil.error }, { status: 400 });
    }
    return NextResponse.json({
      valid: true,
      kode: hasil.voucher.kode,
      tipe: hasil.voucher.tipe,
      nilai: Number(hasil.voucher.nilai),
      reset_harian: Boolean(Number(hasil.voucher.reset_harian)),
      diskon: hasil.diskon,
    });
  } catch (error) {
    return NextResponse.json(
      { valid: false, error: "Gagal memeriksa voucher." },
      { status: 500 }
    );
  }
}

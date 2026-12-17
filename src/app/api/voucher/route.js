import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { ensureAdminTables } from "@/lib/db-init";
import { getSessionUser } from "@/lib/admin-auth";
import { validateVoucher } from "@/lib/voucher";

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

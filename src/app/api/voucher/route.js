import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { ensureAdminTables } from "@/lib/db-init";
import { validateVoucher } from "@/lib/voucher";

export const dynamic = "force-dynamic";

// Dipakai aplikasi saat pembeli menekan "Pakai" di checkout. Diskon yang
// dikembalikan hanya informasi — /api/payment menghitung ulang saat order dibuat.
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const kode = searchParams.get("kode") || "";
  const subtotal = Number(searchParams.get("subtotal") || 0);

  try {
    await ensureAdminTables();
    const hasil = await validateVoucher(pool, { kode, subtotal });
    if (!hasil.ok) {
      return NextResponse.json({ valid: false, error: hasil.error }, { status: 400 });
    }
    return NextResponse.json({
      valid: true,
      kode: hasil.voucher.kode,
      tipe: hasil.voucher.tipe,
      nilai: Number(hasil.voucher.nilai),
      diskon: hasil.diskon,
    });
  } catch (error) {
    return NextResponse.json(
      { valid: false, error: "Gagal memeriksa voucher." },
      { status: 500 }
    );
  }
}

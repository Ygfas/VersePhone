import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

// CRUD brand: tabel `brand` menyimpan nama + logo (BLOB). Logo TIDAK pernah
// dikirim sebagai base64 — pratinjau memakai /api/brand/image/<id>.
export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const [rows] = await pool.query(
      `SELECT b.id_brand, b.nama,
              CASE WHEN b.logo IS NOT NULL AND LENGTH(b.logo) > 0 THEN 1 ELSE 0 END AS has_logo,
              CRC32(b.logo) AS logo_hash,
              (SELECT COUNT(*) FROM produk p WHERE LOWER(p.nama) = LOWER(b.nama)) AS produk_count
         FROM brand b
        ORDER BY b.nama`
    );
    // Brand yang dipakai produk tapi belum punya baris di tabel brand.
    const [missing] = await pool.query(
      `SELECT p.nama, COUNT(*) AS produk_count
         FROM produk p
        WHERE p.nama IS NOT NULL AND p.nama <> ''
          AND NOT EXISTS (SELECT 1 FROM brand b WHERE LOWER(b.nama) = LOWER(p.nama))
        GROUP BY p.nama
        ORDER BY p.nama`
    );

    return NextResponse.json({
      items: rows.map((r) => ({
        id_brand: r.id_brand,
        nama: r.nama,
        has_logo: Number(r.has_logo) === 1,
        logoUrl: Number(r.has_logo) === 1 ? `/api/brand/image/${r.id_brand}${r.logo_hash ? `?v=${r.logo_hash}` : ""}` : null,
        produk_count: Number(r.produk_count || 0),
      })),
      missing: missing.map((r) => ({ nama: r.nama, produk_count: Number(r.produk_count || 0) })),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const fd = await req.formData();
    const nama = String(fd.get("nama") || "").trim();
    const file = fd.get("logo");

    if (!nama) {
      return NextResponse.json({ error: "Nama brand wajib diisi." }, { status: 400 });
    }
    if (nama.length > 150) {
      return NextResponse.json({ error: "Nama brand maksimal 150 karakter." }, { status: 400 });
    }

    const [dup] = await pool.query("SELECT id_brand FROM brand WHERE LOWER(nama) = LOWER(?) LIMIT 1", [nama]);
    if (dup.length > 0) {
      return NextResponse.json({ error: "Brand dengan nama itu sudah ada." }, { status: 409 });
    }

    let logo = null;
    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      if (file.size > 4 * 1024 * 1024) {
        return NextResponse.json({ error: "Ukuran logo maksimal 4 MB." }, { status: 400 });
      }
      if (!String(file.type || "").startsWith("image/")) {
        return NextResponse.json({ error: "Logo harus berupa gambar (JPG/PNG/WEBP)." }, { status: 400 });
      }
      logo = Buffer.from(await file.arrayBuffer());
    }

    const [result] = await pool.query("INSERT INTO brand (nama, logo) VALUES (?, ?)", [nama, logo]);

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "CREATE_BRAND",
      entity: "brand",
      entityId: result.insertId,
      detail: `Brand baru: ${nama}${logo ? ` (logo ${Math.round(logo.length / 1024)} KB)` : ""}`,
    });

    return NextResponse.json({ success: true, id: result.insertId }, { status: 201 });
  } catch (e) {
    if (e?.code === "ER_DUP_ENTRY") {
      return NextResponse.json({ error: "Brand dengan nama itu sudah ada." }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

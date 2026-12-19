import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";

export const dynamic = "force-dynamic";

// PUT: ubah nama brand dan/atau ganti logo (logo opsional).
export async function PUT(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [existing] = await pool.query("SELECT id_brand, nama FROM brand WHERE id_brand = ? LIMIT 1", [id]);
    if (existing.length === 0) {
      return NextResponse.json({ error: "Brand tidak ditemukan." }, { status: 404 });
    }

    const fd = await req.formData();
    const namaRaw = fd.get("nama");
    const file = fd.get("logo");
    const nama = namaRaw == null ? existing[0].nama : String(namaRaw).trim();

    if (!nama) {
      return NextResponse.json({ error: "Nama brand wajib diisi." }, { status: 400 });
    }
    if (nama.length > 150) {
      return NextResponse.json({ error: "Nama brand maksimal 150 karakter." }, { status: 400 });
    }

    const [dup] = await pool.query(
      "SELECT id_brand FROM brand WHERE LOWER(nama) = LOWER(?) AND id_brand <> ? LIMIT 1",
      [nama, id]
    );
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
      await pool.query("UPDATE brand SET nama = ?, logo = ? WHERE id_brand = ?", [nama, logo, id]);
    } else {
      await pool.query("UPDATE brand SET nama = ? WHERE id_brand = ?", [nama, id]);
    }

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "UPDATE_BRAND",
      entity: "brand",
      entityId: id,
      detail: `Ubah brand: ${nama}${logo ? ` (logo ${Math.round(logo.length / 1024)} KB)` : ""}`,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    if (e?.code === "ER_DUP_ENTRY") {
      return NextResponse.json({ error: "Brand dengan nama itu sudah ada." }, { status: 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [existing] = await pool.query("SELECT nama FROM brand WHERE id_brand = ? LIMIT 1", [id]);
    if (existing.length === 0) {
      return NextResponse.json({ error: "Brand tidak ditemukan." }, { status: 404 });
    }
    await pool.query("DELETE FROM brand WHERE id_brand = ?", [id]);

    await logAdminAudit(pool, {
      actor: auth.user,
      action: "DELETE_BRAND",
      entity: "brand",
      entityId: id,
      detail: `Hapus brand: ${existing[0].nama}`,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

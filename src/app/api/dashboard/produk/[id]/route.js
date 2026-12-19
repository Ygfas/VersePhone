import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import { toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

const ALLOWED_RAM = new Set(["3", "4", "6", "8", "12", "16", "32", "-"]);

export async function GET(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  try {
    const [rows] = await pool.query(
      `SELECT p.id_produk, p.nama, p.jenis, p.deskripsi, p.id_kategori,
              k.nama AS kategori, k.slug AS kategori_slug,
              CASE WHEN p.gambar IS NOT NULL AND LENGTH(p.gambar) > 0 THEN 1 ELSE 0 END as has_image,
              d.id_detail_produk, d.RAM, d.ROM, d.SOC, d.jaringan, d.warna, d.harga, d.stok,
              d.\`main camera\` as main_camera,
              d.\`selfie camera\` as selfie_camera,
              d.battery, d.charging, d.os
       FROM produk p
       LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
       LEFT JOIN detail_produk d ON p.id_produk = d.id_produk
       WHERE p.id_produk = ?
       LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const r = rows[0];
    return NextResponse.json({
      ...r,
      hargaIdr: toIdr(r.harga),
      imageUrl: r.has_image ? `/api/product/image/${r.id_produk}` : null,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { id } = await params;
  const connection = await pool.getConnection();
  try {
    const fd = await req.formData();
    const nama = String(fd.get("nama") || "").trim();
    const jenis = String(fd.get("jenis") || "").trim();
    const hargaNum = Number(fd.get("harga"));
    const stokNum = parseInt(String(fd.get("stok") ?? "0"), 10);
    const RAM = String(fd.get("RAM") || "8").trim();
    const ROM = String(fd.get("ROM") || "256 GB").trim();
    const SOC = String(fd.get("SOC") || "-").trim();
    const jaringan = String(fd.get("jaringan") || "5G").trim();
    const warna = String(fd.get("warna") || "").trim();
    const main_camera = String(fd.get("main_camera") || "-").trim();
    const selfie_camera = String(fd.get("selfie_camera") || "-").trim();
    const battery = String(fd.get("battery") || "-").trim();
    const charging = String(fd.get("charging") || "-").trim();
    const os = String(fd.get("os") || "Android").trim();
    const deskripsiRaw = String(fd.get("deskripsi") || "").trim();
    const deskripsi = deskripsiRaw ? deskripsiRaw.slice(0, 8000) : null;
    const gambarFile = fd.get("gambar");
    const idKategoriNum = parseInt(String(fd.get("id_kategori") ?? ""), 10) || 0;

    if (nama.length < 2) {
      return NextResponse.json({ error: "Nama brand minimal 2 karakter." }, { status: 400 });
    }
    if (!Number.isFinite(hargaNum) || hargaNum <= 0) {
      return NextResponse.json({ error: "Harga harus lebih besar dari 0." }, { status: 400 });
    }
    if (!Number.isInteger(stokNum) || stokNum < 0) {
      return NextResponse.json({ error: "Stok harus bilangan bulat 0 atau lebih." }, { status: 400 });
    }
    if (!ALLOWED_RAM.has(RAM)) {
      return NextResponse.json({ error: "Pilihan RAM tidak valid." }, { status: 400 });
    }

    await connection.beginTransaction();

    const [p] = await connection.query(
      `SELECT p.id_produk, p.id_kategori, k.slug AS kategori_slug
       FROM produk p
       LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
       WHERE p.id_produk = ?`,
      [id]
    );
    if (p.length === 0) {
      await connection.rollback();
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    let kategoriId = p[0].id_kategori;
    let kategoriSlug = p[0].kategori_slug;
    if (idKategoriNum > 0) {
      const [kr] = await connection.query(
        "SELECT id_kategori, slug FROM kategori WHERE id_kategori = ?",
        [idKategoriNum]
      );
      if (kr.length === 0) {
        await connection.rollback();
        return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 400 });
      }
      kategoriId = kr[0].id_kategori;
      kategoriSlug = kr[0].slug;
    }
    if (!kategoriId) {
      const [kr] = await connection.query(
        "SELECT id_kategori, slug FROM kategori WHERE slug = 'handphone' LIMIT 1"
      );
      if (kr.length === 0) {
        await connection.rollback();
        return NextResponse.json({ error: "Pilih kategori produk." }, { status: 400 });
      }
      kategoriId = kr[0].id_kategori;
      kategoriSlug = kr[0].slug;
    }
    const isHp = kategoriSlug === "handphone";

    await connection.query(
      `UPDATE detail_produk SET RAM=?, ROM=?, SOC=?, jaringan=?, warna=?, harga=?, stok=?,
       \`main camera\`=?, \`selfie camera\`=?, battery=?, charging=?, os=?
       WHERE id_produk = ?`,
      [
        isHp ? RAM : "-",
        isHp ? ROM : "-",
        isHp ? SOC : "-",
        isHp ? jaringan : "-",
        isHp ? (warna || "Hitam") : warna,
        hargaNum,
        stokNum,
        isHp ? main_camera : "-",
        isHp ? selfie_camera : "-",
        isHp ? battery : "-",
        isHp ? charging : "-",
        isHp ? os : "-",
        id,
      ]
    );

    if (gambarFile && typeof gambarFile.arrayBuffer === "function" && gambarFile.size > 0) {
      if (gambarFile.size > 4 * 1024 * 1024) {
        await connection.rollback();
        return NextResponse.json({ error: "Ukuran gambar maksimal 4 MB." }, { status: 400 });
      }
      const buf = Buffer.from(await gambarFile.arrayBuffer());
      await connection.query(
        "UPDATE produk SET nama=?, jenis=?, deskripsi=?, id_kategori=?, gambar=? WHERE id_produk=?",
        [nama, jenis || nama, deskripsi, kategoriId, buf, id]
      );
    } else {
      await connection.query(
        "UPDATE produk SET nama=?, jenis=?, deskripsi=?, id_kategori=? WHERE id_produk=?",
        [nama, jenis || nama, deskripsi, kategoriId, id]
      );
    }

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "UPDATE_PRODUCT",
      entity: "produk",
      entityId: id,
      detail: `${nama} ${jenis || ""} (Stok: ${stokNum}, Harga: ${hargaNum} jt)`,
    });

    await connection.commit();
    return NextResponse.json({ success: true });
  } catch (e) {
    await connection.rollback();
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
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
    await connection.beginTransaction();

    const [prodRows] = await connection.query(
      "SELECT p.nama, p.jenis, d.id_detail_produk FROM produk p LEFT JOIN detail_produk d ON p.id_produk = d.id_produk WHERE p.id_produk = ?",
      [id]
    );
    if (prodRows.length === 0) {
      await connection.rollback();
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const detailIds = prodRows.map((r) => r.id_detail_produk).filter(Boolean);
    if (detailIds.length > 0) {
      const [trxCount] = await connection.query(
        `SELECT COUNT(*) AS c FROM transaksi WHERE id_detail_produk IN (${detailIds.map(() => "?").join(",")})`,
        detailIds
      );
      if (Number(trxCount[0]?.c || 0) > 0) {
        await connection.rollback();
        return NextResponse.json(
          {
            error:
              "Produk ini sudah pernah masuk transaksi sehingga tidak bisa dihapus permanen. Ubah stok menjadi 0 jika tidak lagi dijual.",
          },
          { status: 409 }
        );
      }
    }

    await connection.query("DELETE FROM detail_produk WHERE id_produk = ?", [id]);
    await connection.query("DELETE FROM produk WHERE id_produk = ?", [id]);

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "DELETE_PRODUCT",
      entity: "produk",
      entityId: id,
      detail: `${prodRows[0].nama} ${prodRows[0].jenis || ""}`.trim(),
    });

    await connection.commit();
    return NextResponse.json({ success: true });
  } catch (e) {
    await connection.rollback();
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  } finally {
    connection.release();
  }
}

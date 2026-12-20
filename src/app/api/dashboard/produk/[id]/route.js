import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import { toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

const ALLOWED_RAM = new Set(["3", "4", "6", "8", "12", "16", "32", "-"]);

function parseVariantsField(fd) {
  const raw = fd.get("variants");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function validasiVarianHp(list) {
  const seen = new Set();
  const out = [];
  for (const v of list) {
    const item = {
      id_detail_produk: v?.id_detail_produk ? Number(v.id_detail_produk) : null,
      RAM: String(v?.RAM ?? "").trim(),
      ROM: String(v?.ROM ?? "").trim(),
      harga: Number(v?.harga),
      stok: parseInt(String(v?.stok ?? ""), 10),
    };
    if (!ALLOWED_RAM.has(item.RAM) || item.RAM === "-") {
      return { error: "Pilihan RAM tidak valid (gunakan 3, 4, 6, 8, 12, 16, atau 32)." };
    }
    if (!item.ROM || item.ROM.length > 11) {
      return { error: "ROM varian wajib diisi (maks 11 karakter)." };
    }
    if (!Number.isFinite(item.harga) || item.harga <= 0) {
      return { error: "Harga varian harus lebih besar dari 0." };
    }
    if (!Number.isInteger(item.stok) || item.stok < 0) {
      return { error: "Stok varian harus bilangan bulat 0 atau lebih." };
    }
    const key = `${item.RAM}|${item.ROM}`;
    if (seen.has(key)) {
      return { error: `Varian ${item.RAM}/${item.ROM} duplikat.` };
    }
    seen.add(key);
    out.push(item);
  }
  return { variants: out };
}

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
       ORDER BY d.harga ASC, d.id_detail_produk ASC`,
      [id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const r = rows[0];
    const variants = rows
      .filter((x) => x.id_detail_produk != null)
      .map((x) => ({
        id_detail_produk: x.id_detail_produk,
        RAM: x.RAM,
        ROM: x.ROM,
        harga: x.harga,
        stok: x.stok,
      }));
    return NextResponse.json({
      ...r,
      variants,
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
    let hargaNum = Number(fd.get("harga"));
    let stokNum = parseInt(String(fd.get("stok") ?? "0"), 10);
    let RAM = String(fd.get("RAM") || "8").trim();
    let ROM = String(fd.get("ROM") || "256 GB").trim();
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
    const parsedVariants = parseVariantsField(fd);

    if (parsedVariants) {
      if (!Number.isFinite(hargaNum) || hargaNum <= 0) hargaNum = Number(parsedVariants[0]?.harga);
      if (!Number.isInteger(stokNum) || stokNum < 0) stokNum = parseInt(String(parsedVariants[0]?.stok ?? ""), 10);
      if (parsedVariants[0]?.RAM) RAM = String(parsedVariants[0].RAM).trim();
      if (parsedVariants[0]?.ROM) ROM = String(parsedVariants[0].ROM).trim();
    }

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

    let variants;
    if (isHp) {
      const base = parsedVariants || [{ RAM, ROM, harga: hargaNum, stok: stokNum }];
      const cek = validasiVarianHp(base);
      if (cek.error) {
        await connection.rollback();
        return NextResponse.json({ error: cek.error }, { status: 400 });
      }
      variants = cek.variants;
    } else {
      variants = [{ RAM: "-", ROM: "-", harga: hargaNum, stok: stokNum }];
    }

    const shared = [
      isHp ? SOC : "-",
      isHp ? jaringan : "-",
      isHp ? (warna || "Hitam") : warna,
      isHp ? main_camera : "-",
      isHp ? selfie_camera : "-",
      isHp ? battery : "-",
      isHp ? charging : "-",
      isHp ? os : "-",
    ];

    const [existingRows] = await connection.query(
      "SELECT id_detail_produk, RAM, ROM FROM detail_produk WHERE id_produk = ? ORDER BY id_detail_produk ASC",
      [id]
    );
    const existingById = new Map(existingRows.map((r) => [Number(r.id_detail_produk), r]));
    const usedIds = new Set();

    for (const v of variants) {
      let targetId = null;
      if (v.id_detail_produk && existingById.has(Number(v.id_detail_produk))) {
        targetId = Number(v.id_detail_produk);
      } else {
        const cocok = existingRows.find(
          (r) => !usedIds.has(Number(r.id_detail_produk)) && r.RAM === v.RAM && r.ROM === v.ROM
        );
        if (cocok) targetId = Number(cocok.id_detail_produk);
      }

      if (targetId) {
        usedIds.add(targetId);
        await connection.query(
          `UPDATE detail_produk SET RAM=?, ROM=?, SOC=?, jaringan=?, warna=?, harga=?, stok=?,
           \`main camera\`=?, \`selfie camera\`=?, battery=?, charging=?, os=?
           WHERE id_detail_produk = ? AND id_produk = ?`,
          [v.RAM, v.ROM, ...shared.slice(0, 2), shared[2], v.harga, v.stok, ...shared.slice(3), targetId, id]
        );
      } else {
        await connection.query(
          `INSERT INTO detail_produk (id_produk, RAM, ROM, SOC, jaringan, warna, harga, stok, \`main camera\`, \`selfie camera\`, battery, charging, os)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, v.RAM, v.ROM, ...shared.slice(0, 2), shared[2], v.harga, v.stok, ...shared.slice(3)]
        );
      }
    }

    const removedIds = existingRows
      .map((r) => Number(r.id_detail_produk))
      .filter((rid) => !usedIds.has(rid));
    for (const rid of removedIds) {
      const [[trx]] = await connection.query(
        "SELECT COUNT(*) AS c FROM transaksi WHERE id_detail_produk = ?",
        [rid]
      );
      const [[oi]] = await connection.query(
        "SELECT COUNT(*) AS c FROM order_item WHERE id_detail_produk = ?",
        [rid]
      );
      if (Number(trx?.c || 0) > 0 || Number(oi?.c || 0) > 0) {
        await connection.rollback();
        return NextResponse.json(
          { error: "Varian yang sudah dipakai transaksi tidak bisa dihapus. Ubah stoknya menjadi 0." },
          { status: 409 }
        );
      }
      await connection.query("DELETE FROM cart_item WHERE id_detail_produk = ?", [rid]);
      await connection.query("DELETE FROM detail_produk WHERE id_detail_produk = ? AND id_produk = ?", [
        rid,
        id,
      ]);
    }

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
      detail: `${nama} ${jenis || ""} (${variants.length} varian, Stok: ${stokNum}, Harga: ${hargaNum} jt)`,
    });

    await connection.commit();
    return NextResponse.json({ success: true, variants: variants.length });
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
      await connection.query(
        `DELETE FROM cart_item WHERE id_detail_produk IN (${detailIds.map(() => "?").join(",")})`,
        detailIds
      );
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

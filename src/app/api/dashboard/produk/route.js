import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import { escapeLike, toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

const SORT_MAP = {
  newest: "p.id_produk DESC",
  oldest: "p.id_produk ASC",
  name_asc: "p.nama ASC, p.id_produk ASC",
  name_desc: "p.nama DESC, p.id_produk DESC",
  price_asc: "d.harga ASC, p.id_produk ASC",
  price_desc: "d.harga DESC, p.id_produk DESC",
  stock_asc: "d.stok ASC, p.id_produk ASC",
  stock_desc: "d.stok DESC, p.id_produk DESC",
};

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const sortKey = searchParams.get("sort") || "newest";
  const stockFilter = searchParams.get("stock") || "all"; // all | low | out
  const paginated = searchParams.get("paginated") === "1";
  const compact = searchParams.get("compact") === "1";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));
  const offset = (page - 1) * limit;

  try {
    const conditions = [];
    const params = [];

    if (q) {
      const like = `%${escapeLike(q)}%`;
      conditions.push(
        "(p.nama LIKE ? ESCAPE '\\\\' OR p.jenis LIKE ? ESCAPE '\\\\' OR d.SOC LIKE ? ESCAPE '\\\\' OR k.nama LIKE ? ESCAPE '\\\\')"
      );
      params.push(like, like, like, like);
    }

    if (stockFilter === "low") {
      conditions.push("d.stok > 0 AND d.stok < 10");
    } else if (stockFilter === "out") {
      conditions.push("d.stok <= 0");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderBy = SORT_MAP[sortKey] || SORT_MAP.newest;

    const imageSelect = compact
      ? "NULL as gambar, CASE WHEN p.gambar IS NOT NULL AND LENGTH(p.gambar) > 0 THEN 1 ELSE 0 END as has_image"
      : "TO_BASE64(p.gambar) as gambar";

    let sql = `
      SELECT p.id_produk, p.nama, p.deskripsi, d.harga, d.stok, d.id_detail_produk,
             ${imageSelect},
             p.jenis, p.id_kategori, k.nama AS kategori, k.slug AS kategori_slug, d.RAM, d.ROM, d.SOC, d.jaringan, d.warna,
             d.\`main camera\` as main_camera,
             d.\`selfie camera\` as selfie_camera,
             d.battery, d.charging, d.os
      FROM produk p
      LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
      LEFT JOIN (
        SELECT d2.*, ROW_NUMBER() OVER (
          PARTITION BY d2.id_produk ORDER BY (d2.stok > 0) DESC, d2.harga ASC, d2.id_detail_produk ASC
        ) AS rn
        FROM detail_produk d2
      ) d ON d.id_produk = p.id_produk AND d.rn = 1
      ${whereClause}
      ORDER BY ${orderBy}
    `;

    if (paginated) {
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM produk p
         LEFT JOIN kategori k ON k.id_kategori = p.id_kategori
         LEFT JOIN (
           SELECT d2.*, ROW_NUMBER() OVER (
             PARTITION BY d2.id_produk ORDER BY (d2.stok > 0) DESC, d2.harga ASC, d2.id_detail_produk ASC
           ) AS rn
           FROM detail_produk d2
         ) d ON d.id_produk = p.id_produk AND d.rn = 1
         ${whereClause}`,
        params
      );
      const total = Number(countRows[0]?.total || 0);

      sql += " LIMIT ? OFFSET ?";
      const [rows] = await pool.query(sql, [...params, limit, offset]);

      const items = rows.map((r) => ({
        ...r,
        hargaIdr: toIdr(r.harga),
        imageUrl: r.has_image || r.gambar ? `/api/product/image/${r.id_produk}` : null,
      }));

      return NextResponse.json({
        items,
        total,
        page,
        limit,
        hasMore: offset + items.length < total,
      });
    }

    const [rows] = await pool.query(sql, params);
    return NextResponse.json(rows);
  } catch (e) {
    console.error("GET /api/dashboard/produk Error:", e.message);
    return NextResponse.json({ error: "Gagal memuat daftar produk." }, { status: 500 });
  }
}

const ALLOWED_RAM = new Set(["3", "4", "6", "8", "12", "16", "32", "-"]);

export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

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
      return NextResponse.json(
        { error: "Pilihan RAM tidak valid (gunakan 3, 4, 6, 8, 12, 16, 32, atau -)." },
        { status: 400 }
      );
    }

    let gambarBuffer = Buffer.alloc(0);
    if (gambarFile && typeof gambarFile.arrayBuffer === "function" && gambarFile.size > 0) {
      if (gambarFile.size > 4 * 1024 * 1024) {
        return NextResponse.json({ error: "Ukuran gambar maksimal 4 MB." }, { status: 400 });
      }
      gambarBuffer = Buffer.from(await gambarFile.arrayBuffer());
    }

    await connection.beginTransaction();

    let kategori;
    if (idKategoriNum > 0) {
      const [kr] = await connection.query(
        "SELECT id_kategori, slug FROM kategori WHERE id_kategori = ?",
        [idKategoriNum]
      );
      kategori = kr[0];
      if (!kategori) {
        await connection.rollback();
        return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 400 });
      }
    } else {
      const [kr] = await connection.query(
        "SELECT id_kategori, slug FROM kategori WHERE slug = 'handphone' LIMIT 1"
      );
      kategori = kr[0];
      if (!kategori) {
        await connection.rollback();
        return NextResponse.json({ error: "Pilih kategori produk." }, { status: 400 });
      }
    }
    const isHp = kategori.slug === "handphone";

    // Varian RAM/ROM (HP): tiap varian satu baris detail_produk.
    let variants = null;
    const variantsRaw = fd.get("variants");
    if (variantsRaw) {
      try {
        const parsed = JSON.parse(String(variantsRaw));
        if (Array.isArray(parsed) && parsed.length > 0) variants = parsed;
      } catch {
        variants = null;
      }
    }
    if (!variants) variants = [{ RAM, ROM, harga: hargaNum, stok: stokNum }];
    if (!isHp) variants = [{ RAM: "-", ROM: "-", harga: hargaNum, stok: stokNum }];

    if (isHp) {
      const seen = new Set();
      variants = variants.map((v) => ({
        RAM: String(v?.RAM ?? "").trim(),
        ROM: String(v?.ROM ?? "").trim(),
        harga: Number(v?.harga),
        stok: parseInt(String(v?.stok ?? ""), 10),
      }));
      for (const v of variants) {
        if (!ALLOWED_RAM.has(v.RAM) || v.RAM === "-") {
          return NextResponse.json(
            { error: "Pilihan RAM tidak valid (gunakan 3, 4, 6, 8, 12, 16, atau 32)." },
            { status: 400 }
          );
        }
        if (!v.ROM || v.ROM.length > 11) {
          return NextResponse.json({ error: "ROM varian wajib diisi (maks 11 karakter)." }, { status: 400 });
        }
        if (!Number.isFinite(v.harga) || v.harga <= 0) {
          return NextResponse.json({ error: "Harga varian harus lebih besar dari 0." }, { status: 400 });
        }
        if (!Number.isInteger(v.stok) || v.stok < 0) {
          return NextResponse.json({ error: "Stok varian harus bilangan bulat 0 atau lebih." }, { status: 400 });
        }
        const key = `${v.RAM}|${v.ROM}`;
        if (seen.has(key)) {
          return NextResponse.json({ error: `Varian ${v.RAM}/${v.ROM} duplikat.` }, { status: 400 });
        }
        seen.add(key);
      }
    }

    const [produkResult] = await connection.query(
      "INSERT INTO produk (nama, jenis, deskripsi, gambar, id_kategori) VALUES (?, ?, ?, ?, ?)",
      [nama, jenis || nama, deskripsi, gambarBuffer, kategori.id_kategori]
    );
    const id_produk = produkResult.insertId;

    for (const v of variants) {
      await connection.query(
        `INSERT INTO detail_produk (id_produk, RAM, ROM, SOC, jaringan, warna, harga, stok, \`main camera\`, \`selfie camera\`, battery, charging, os)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id_produk,
          isHp ? v.RAM : "-",
          isHp ? v.ROM : "-",
          isHp ? SOC : "-",
          isHp ? jaringan : "-",
          isHp ? (warna || "Hitam") : warna,
          v.harga,
          v.stok,
          isHp ? main_camera : "-",
          isHp ? selfie_camera : "-",
          isHp ? battery : "-",
          isHp ? charging : "-",
          isHp ? os : "-",
        ]
      );
    }

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "CREATE_PRODUCT",
      entity: "produk",
      entityId: id_produk,
      detail: `${nama} ${jenis || ""} (Stok: ${stokNum}, Harga: ${hargaNum} jt)`,
    });

    await connection.commit();
    return NextResponse.json({ success: true, id_produk }, { status: 201 });
  } catch (e) {
    await connection.rollback();
    console.error("POST /api/dashboard/produk Error:", e.message);
    return NextResponse.json({ error: "Gagal menambah produk." }, { status: 500 });
  } finally {
    connection.release();
  }
}

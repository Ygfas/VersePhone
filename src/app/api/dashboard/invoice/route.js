import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/db-init";
import { isImageHex, jakartaNowSql, PAID_STATUSES } from "@/lib/payment-sync";
import { escapeLike, toIdr } from "@/lib/dashboard-helpers";

export const dynamic = "force-dynamic";

const SORT_MAP = {
  newest: "t.id_transaksi DESC",
  oldest: "t.id_transaksi ASC",
  total_desc: "COALESCE(t.total_bayar, dp.harga * 1000000) DESC, t.id_transaksi DESC",
  total_asc: "COALESCE(t.total_bayar, dp.harga * 1000000) ASC, t.id_transaksi DESC",
};

const VALID_STATUSES = new Set(["Pending", "Process", "Shipped", "Delivered", "Success", "Cancelled"]);

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const status = (searchParams.get("status") || "").trim();
  const sortKey = searchParams.get("sort") || "newest";
  const from = (searchParams.get("from") || "").trim();
  const to = (searchParams.get("to") || "").trim();
  const paginated = searchParams.get("paginated") === "1";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));
  const offset = (page - 1) * limit;

  try {
    const conditions = [];
    const params = [];

    if (q) {
      const like = `%${escapeLike(q)}%`;
      conditions.push(
        "(t.kode_transaksi LIKE ? ESCAPE '\\\\' OR p.nama LIKE ? ESCAPE '\\\\' OR p.jenis LIKE ? ESCAPE '\\\\' OR f.first_name LIKE ? ESCAPE '\\\\' OR f.user_name LIKE ? ESCAPE '\\\\' OR f.alamat LIKE ? ESCAPE '\\\\')"
      );
      params.push(like, like, like, like, like, like);
    }

    if (status && VALID_STATUSES.has(status)) {
      conditions.push("t.status = ?");
      params.push(status);
    }

    if (from) {
      conditions.push("pem.waktu_pembayaran >= ?");
      params.push(`${from} 00:00:00`);
    }
    if (to) {
      conditions.push("pem.waktu_pembayaran <= ?");
      params.push(`${to} 23:59:59`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderBy = SORT_MAP[sortKey] || SORT_MAP.newest;

    const baseSelect = `
      SELECT
        t.id_transaksi,
        t.id_user,
        t.kode_transaksi,
        t.status,
        t.metode,
        t.qty,
        t.id_detail_produk,
        t.total_bayar,
        p.id_produk,
        p.nama AS brand_produk,
        COALESCE(p.jenis, p.nama) AS nama_produk,
        dp.RAM,
        dp.ROM,
        dp.warna,
        dp.harga,
        f.first_name,
        f.user_name,
        f.alamat,
        f.no_tlp_or_email,
        pem.waktu_pembayaran,
        LEFT(HEX(pem.bukti_pembayaran), 8) AS proof_hex
        ${paginated ? "" : ", TO_BASE64(pem.bukti_pembayaran) as bukti_pembayaran"}
      FROM transaksi t
      LEFT JOIN (SELECT id_transaksi, MIN(id_item) AS id_item FROM order_item GROUP BY id_transaksi) omin
        ON omin.id_transaksi = t.id_transaksi
      LEFT JOIN order_item oi ON oi.id_item = omin.id_item
      LEFT JOIN detail_produk dp ON dp.id_detail_produk = COALESCE(oi.id_detail_produk, t.id_detail_produk)
      LEFT JOIN produk p ON dp.id_produk = p.id_produk
      LEFT JOIN form_transaksi f ON t.id_form = f.id_form
      LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
    `;

    if (paginated) {
      const [[countRows], [statusCountRows]] = await Promise.all([
        pool.query(
          `SELECT COUNT(*) AS total
           FROM transaksi t
           LEFT JOIN (SELECT id_transaksi, MIN(id_item) AS id_item FROM order_item GROUP BY id_transaksi) omin
             ON omin.id_transaksi = t.id_transaksi
           LEFT JOIN order_item oi ON oi.id_item = omin.id_item
           LEFT JOIN detail_produk dp ON dp.id_detail_produk = COALESCE(oi.id_detail_produk, t.id_detail_produk)
           LEFT JOIN produk p ON dp.id_produk = p.id_produk
           LEFT JOIN form_transaksi f ON t.id_form = f.id_form
           LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
           ${whereClause}`,
          params
        ),
        pool.query("SELECT status, COUNT(*) AS c FROM transaksi GROUP BY status"),
      ]);

      const total = Number(countRows[0]?.total || 0);
      const [rows] = await pool.query(`${baseSelect} ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`, [
        ...params,
        limit,
        offset,
      ]);

      const statusCounts = { Semua: 0 };
      for (const s of VALID_STATUSES) statusCounts[s] = 0;
      for (const r of statusCountRows) {
        statusCounts[r.status] = Number(r.c || 0);
        statusCounts.Semua += Number(r.c || 0);
      }

      const items = rows.map((r) => {
        const hasProof = isImageHex(r.proof_hex);
        const isPaid = PAID_STATUSES.has(r.status);
        return {
          id_transaksi: r.id_transaksi,
          kode_transaksi: r.kode_transaksi,
          status: r.status,
          metode: r.metode || null,
          qty: Number(r.qty) || 1,
          nama_produk: r.nama_produk || "Produk VersePhone",
          brand_produk: r.brand_produk,
          specs: [r.RAM ? `${r.RAM}GB` : null, r.ROM, r.warna].filter(Boolean).join(" / "),
          harga: Number(r.harga || 0),
          hargaIdr: Number(r.total_bayar) > 0 ? Math.round(Number(r.total_bayar)) : toIdr(r.harga),
          pembeli: [r.first_name, r.user_name].filter(Boolean).join(" ").trim() || "Pelanggan",
          alamat: r.alamat || "-",
          kontak: r.no_tlp_or_email || "-",
          waktu_pembayaran: r.waktu_pembayaran || "-",
          hasProof,
          waitingReview: hasProof && !isPaid,
          imageUrl: r.id_produk ? `/api/product/image/${r.id_produk}` : null,
        };
      });

      return NextResponse.json({
        items,
        total,
        page,
        limit,
        hasMore: offset + items.length < total,
        statusCounts,
      });
    }

    const [rows] = await pool.query(`${baseSelect} ${whereClause} ORDER BY ${orderBy}`, params);
    return NextResponse.json(rows);
  } catch (e) {
    console.error("GET /api/dashboard/invoice Error:", e.message);
    return NextResponse.json({ error: "Gagal memuat daftar invoice." }, { status: 500 });
  }
}

/**
 * POST /api/dashboard/invoice
 * Admin membuat transaksi manual dengan validasi stok atomik (SELECT ... FOR UPDATE).
 */
export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const connection = await pool.getConnection();
  try {
    const body = await req.json();
    const id_produk = parseInt(String(body.id_produk || "0"), 10);
    const id_user = body.id_user ? parseInt(String(body.id_user), 10) : null;
    const customer_name = String(body.customer_name || "").trim();
    const contact = String(body.contact || "").trim();
    const address = String(body.address || "").trim();
    const initialStatus = VALID_STATUSES.has(body.status) ? body.status : "Process";

    if (!id_produk) {
      return NextResponse.json({ error: "Pilih produk terlebih dahulu." }, { status: 400 });
    }
    if (customer_name.length < 2) {
      return NextResponse.json({ error: "Nama pelanggan minimal 2 karakter." }, { status: 400 });
    }
    if (contact.length < 4) {
      return NextResponse.json({ error: "Kontak pelanggan wajib diisi." }, { status: 400 });
    }
    if (address.length < 5) {
      return NextResponse.json({ error: "Alamat pengiriman minimal 5 karakter." }, { status: 400 });
    }

    await connection.beginTransaction();

    const [prodRows] = await connection.query(
      `SELECT d.id_detail_produk, d.stok, d.harga, p.nama, p.jenis
       FROM detail_produk d
       JOIN produk p ON d.id_produk = p.id_produk
       WHERE p.id_produk = ?
       LIMIT 1
       FOR UPDATE`,
      [id_produk]
    );

    if (prodRows.length === 0) {
      await connection.rollback();
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const detail = prodRows[0];
    if (initialStatus !== "Cancelled" && Number(detail.stok) < 1) {
      await connection.rollback();
      return NextResponse.json(
        { error: `Stok ${detail.jenis || detail.nama} habis (tersisa ${detail.stok}).` },
        { status: 409 }
      );
    }

    if (initialStatus !== "Cancelled") {
      await connection.query(
        "UPDATE detail_produk SET stok = stok - 1 WHERE id_detail_produk = ?",
        [detail.id_detail_produk]
      );
    }

    const nameParts = customer_name.split(/\s+/);
    const firstName = nameParts[0].slice(0, 50);
    const lastName = (nameParts.slice(1).join(" ") || "-").slice(0, 50);

    const [formRes] = await connection.query(
      "INSERT INTO form_transaksi (id_user, first_name, user_name, alamat, no_tlp_or_email) VALUES (?, ?, ?, ?, ?)",
      [id_user, firstName, lastName, address, contact.slice(0, 100)]
    );

    const nowSql = jakartaNowSql();
    const [payRes] = await connection.query(
      "INSERT INTO pembayaran (waktu_pembayaran, bukti_pembayaran) VALUES (?, ?)",
      [nowSql, Buffer.from(JSON.stringify({ source: "admin_manual", created_by: auth.user.username }))]
    );

    const kodeTransaksi = `TRX-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const [trxRes] = await connection.query(
      `INSERT INTO transaksi (id_user, kode_transaksi, status, id_detail_produk, id_form, id_alamat, id_pembayaran, total_bayar)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      [id_user, kodeTransaksi, initialStatus, detail.id_detail_produk, formRes.insertId, payRes.insertId, Math.round(Number(detail.harga || 0) * 1000000)]
    );

    await logAdminAudit(connection, {
      actor: auth.user,
      action: "CREATE_INVOICE",
      entity: "transaksi",
      entityId: kodeTransaksi,
      detail: `${detail.jenis || detail.nama} (${initialStatus}) untuk ${customer_name}`,
    });

    await connection.commit();
    return NextResponse.json(
      {
        success: true,
        id_transaksi: trxRes.insertId,
        kode_transaksi: kodeTransaksi,
        totalIdr: toIdr(detail.harga),
      },
      { status: 201 }
    );
  } catch (e) {
    await connection.rollback();
    console.error("POST /api/dashboard/invoice Error:", e.message);
    return NextResponse.json({ error: "Gagal membuat transaksi." }, { status: 500 });
  } finally {
    connection.release();
  }
}

import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { isImageHex, orderCreatedAtMs } from "@/lib/payment-sync";
import { getSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

// ── GET: Ambil riwayat transaksi milik user yang sedang login ──
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const session = await getSessionUser(req);
  const order_ids = searchParams.get("order_ids");

  // Tamu boleh cek status lewat kode pesanan; selain itu wajib login.
  if (!session && !order_ids) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  // Admin boleh melihat user lain lewat ?id_user=; user biasa selalu milik sendiri.
  const requested = searchParams.get("id_user");
  const id_user = session?.role === "admin" ? requested : session?.id_user ?? null;

  try {
    let sql = `
      SELECT 
        t.id_transaksi,
        t.id_user,
        t.kode_transaksi,
        t.status,
        t.metode,
        t.id_detail_produk,
        t.voucher,
        t.diskon,
        t.resi,
        t.total_bayar,
        p.id_produk,
        p.nama as brand_produk,
        COALESCE(p.jenis, p.nama) as nama_produk,
        dp.RAM,
        dp.ROM,
        dp.warna,
        dp.harga,
        t.qty,
        f.first_name,
        f.user_name,
        f.alamat,
        f.no_tlp_or_email,
        DATE_FORMAT(pem.waktu_pembayaran, '%Y-%m-%d %H:%i:%s') AS waktu_sql,
        LEFT(HEX(pem.bukti_pembayaran), 8) AS proof_hex
      FROM transaksi t
      LEFT JOIN (SELECT id_transaksi, MIN(id_item) AS id_item FROM order_item GROUP BY id_transaksi) omin
        ON omin.id_transaksi = t.id_transaksi
      LEFT JOIN order_item oi ON oi.id_item = omin.id_item
      LEFT JOIN detail_produk dp ON dp.id_detail_produk = COALESCE(oi.id_detail_produk, t.id_detail_produk)
      LEFT JOIN produk p ON dp.id_produk = p.id_produk
      LEFT JOIN form_transaksi f ON t.id_form = f.id_form
      LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
    `;

    const conditions = [];
    const params = [];

    // Filter ketat berdasarkan id_user yang sedang login (AND, bukan OR)
    if (id_user && id_user !== "null" && id_user !== "undefined" && !isNaN(Number(id_user))) {
      conditions.push("t.id_user = ?");
      params.push(Number(id_user));
    } else {
      // Jika tidak ada user login, hanya ambil transaksi yang id_user-nya NULL (guest)
      conditions.push("t.id_user IS NULL");
      if (order_ids && order_ids.trim() !== "") {
        const idList = order_ids
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (idList.length > 0) {
          conditions.push(`t.kode_transaksi IN (${idList.map(() => "?").join(",")})`);
          params.push(...idList);
        }
      }
    }

    // Gabungkan filter dengan operator AND
    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }

    sql += " ORDER BY t.id_transaksi DESC LIMIT 50";

    const [rows] = await pool.query(sql, params);

    // Format data untuk kebutuhan frontend
    const formatted = rows.map((r) => {
      // Harga varian (juta) -> rupiah, dipakai hanya sebagai fallback order lama.
      const hargaVarian = r.harga
        ? Math.round(parseFloat(r.harga) * 1000000)
        : 0;
      // Nominal yang benar-benar dibayar (termasuk ongkir/biaya - diskon).
      const numericPrice = Number(r.total_bayar) > 0
        ? Math.round(Number(r.total_bayar))
        : hargaVarian * (Number(r.qty) || 1);

      // Format tanggal (selalu ditampilkan dalam zona Asia/Jakarta).
      // Epoch di kode transaksi dipakai lebih dulu supaya baris lama yang
      // tersimpan dalam UTC tetap tampil di jam yang benar.
      let formattedDate = "-";
      const createdMs = orderCreatedAtMs(r.kode_transaksi, r.waktu_sql || null);
      if (r.waktu_sql || r.kode_transaksi) {
        try {
          const ms = createdMs;
          if (Number.isFinite(ms)) {
            formattedDate = new Intl.DateTimeFormat("id-ID", {
              timeZone: "Asia/Jakarta",
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(ms));
          } else {
            formattedDate = String(r.waktu_sql || "-");
          }
        } catch {
          formattedDate = String(r.waktu_sql || "-");
        }
      }

      const hasProof = isImageHex(r.proof_hex);
      const isPaid = ["Process", "Shipped", "Delivered", "Success"].includes(r.status);

      return {
        id: r.kode_transaksi,
        id_transaksi: r.id_transaksi,
        kode_transaksi: r.kode_transaksi,
        status: r.status, // 'Pending', 'Process', 'Shipped', 'Delivered', 'Cancelled'
        name: r.nama_produk || r.brand_produk || "Smartphone Versephone",
        brand: r.brand_produk,
        ram: r.RAM ? `${r.RAM} GB` : null,
        rom: r.ROM,
        color: r.warna,
        qty: Number(r.qty) || 1,
        metode: r.metode || null,
        voucher: r.voucher || null,
        discount: Number(r.diskon) || 0,
        resi: r.resi || null,
        createdAtMs: Number.isFinite(createdMs) ? createdMs : null,
        price: numericPrice,
        priceFormatted: `Rp ${numericPrice.toLocaleString("id-ID")}`,
        date: formattedDate,
        rawDate: r.waktu_sql,
        hasProof,
        waitingReview: hasProof && !isPaid,
        image: r.id_produk ? `/api/product/image/${r.id_produk}` : null,
        alamat: r.alamat,
        recipient: r.first_name || r.user_name,
        phone: r.no_tlp_or_email,
      };
    });

    return NextResponse.json(formatted, { status: 200 });
  } catch (error) {
    console.error("[GET /api/transaksi] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

// ── PATCH: Konfirmasi pesanan (Diterima / Selesai oleh user) ──
export async function PATCH(req) {
  try {
    const session = await getSessionUser(req);
    if (!session) {
      return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
    }

    const body = await req.json();
    const { order_id, id_transaksi, status } = body;

    const targetIdentifier = order_id || id_transaksi;
    if (!targetIdentifier) {
      return NextResponse.json(
        { error: "order_id atau id_transaksi wajib disertakan." },
        { status: 400 }
      );
    }

    const newStatus = status || "Delivered";
    const allowedStatuses = ["Delivered", "Cancelled", "Success"];
    if (!allowedStatuses.includes(newStatus)) {
      return NextResponse.json(
        { error: `Status ${newStatus} tidak diperbolehkan untuk konfirmasi user.` },
        { status: 400 }
      );
    }

    // User biasa hanya boleh mengubah status pesanannya sendiri.
    const ownOnly = session.role !== "admin";
    let sql = "";
    let params = [];
    if (order_id) {
      sql = `UPDATE transaksi SET status = ? WHERE kode_transaksi = ?${ownOnly ? " AND id_user = ?" : ""}`;
      params = ownOnly ? [newStatus, order_id, session.id_user] : [newStatus, order_id];
    } else {
      sql = `UPDATE transaksi SET status = ? WHERE id_transaksi = ?${ownOnly ? " AND id_user = ?" : ""}`;
      params = ownOnly ? [newStatus, id_transaksi, session.id_user] : [newStatus, id_transaksi];
    }

    const [result] = await pool.query(sql, params);

    if (result.affectedRows === 0) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }

    console.info(
      `[PATCH /api/transaksi] Transaksi ${targetIdentifier} status diupdate ke: ${newStatus}`
    );

    return NextResponse.json({
      success: true,
      message: "Pesanan berhasil dikonfirmasi.",
      order_id: targetIdentifier,
      status: newStatus,
    });
  } catch (error) {
    console.error("[PATCH /api/transaksi] Error:", error.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSnapClient } from "@/lib/midtrans";
import { jakartaNowSql, syncTransaction } from "@/lib/payment-sync";
import { validateVoucher, recordVoucherClaim } from "@/lib/voucher";
import { getSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const connection = await pool.getConnection();

  try {
    const contentType = req.headers.get("content-type") || "";

    // ── Handle multipart/form-data (Manual upload bukti transfer dari web) ──
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const id_produk = formData.get("id_produk");
      const first_name = formData.get("first_name");
      const user_name = formData.get("user_name");
      const alamat = formData.get("alamat");
      const no_tlp_or_email = formData.get("no_tlp_or_email");
      const file = formData.get("bukti_pembayaran");
      const id_user = formData.get("id_user");
      const id_alamat = formData.get("id_alamat");

      if (!id_produk || !first_name || !user_name || !alamat || !no_tlp_or_email) {
        return NextResponse.json({ error: "Semua field wajib diisi." }, { status: 400 });
      }

      await connection.beginTransaction();

      const pid = Number(id_produk);
      const [detailRows] = await connection.query(
        `SELECT id_detail_produk, stok, harga FROM detail_produk 
         WHERE id_detail_produk = ? OR id_produk = ? 
         LIMIT 1 FOR UPDATE`,
        [pid, pid]
      );

      if (detailRows.length === 0 || detailRows[0].stok < 1) {
        throw new Error("Stok produk sudah habis atau produk tidak ditemukan.");
      }
      const id_detail_produk = detailRows[0].id_detail_produk;

      const totalQty = 1; // Manual upload default qty = 1

      await connection.query(
        "UPDATE detail_produk SET stok = stok - ? WHERE id_detail_produk = ?",
        [totalQty, id_detail_produk]
      );

      // Validasi id_user
      let validIdUser = null;
      const numUser = Number(id_user);
      if (id_user && !isNaN(numUser) && numUser > 0 && numUser <= 2147483647) {
        const [usr] = await connection.query("SELECT id_user FROM user WHERE id_user = ? LIMIT 1", [numUser]);
        if (usr.length > 0) validIdUser = numUser;
      }

      // Validasi id_alamat
      let validIdalamat = null;
      const numalamat = Number(id_alamat);
      if (id_alamat && !isNaN(numalamat) && numalamat > 0 && numalamat <= 2147483647) {
        const [addr] = await connection.query("SELECT id_alamat FROM alamat_user WHERE id_alamat = ? LIMIT 1", [numalamat]);
        if (addr.length > 0) validIdalamat = numalamat;
      }

      const [formResult] = await connection.query(
        `INSERT INTO form_transaksi (id_user, first_name, user_name, alamat, no_tlp_or_email) 
         VALUES (?, ?, ?, ?, ?)`,
        [validIdUser, first_name, user_name, alamat, no_tlp_or_email]
      );

      let buffer = Buffer.from("");
      if (file && typeof file.arrayBuffer === "function") {
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength > 0) {
          buffer = Buffer.from(bytes);
        }
      }

      const now = jakartaNowSql();
      const [bayarResult] = await connection.query(
        "INSERT INTO pembayaran (waktu_pembayaran, bukti_pembayaran) VALUES (?, ?)",
        [now, buffer]
      );

      const kode_transaksi = `TRX-${Date.now()}`;
      const [trxResult] = await connection.query(
        `INSERT INTO transaksi (id_user, kode_transaksi, status, id_detail_produk, id_form, id_alamat, id_pembayaran) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [validIdUser, kode_transaksi, "Pending", id_detail_produk, formResult.insertId, validIdalamat, bayarResult.insertId]
      );
      await connection.query(
        "INSERT INTO order_item (id_transaksi, id_detail_produk, qty, harga) VALUES (?, ?, ?, ?)",
        [trxResult.insertId, id_detail_produk, totalQty, Math.round(Number(detailRows[0].harga || 0) * 1000000)]
      );

      await connection.commit();
      return NextResponse.json({ success: true, kode_transaksi }, { status: 201 });
    }

    // ── Handle application/json (Midtrans Payment Gateway Flow) ──
    const body = await req.json();
    console.log("[API /api/payment] Received body:", body);
    const {
      id_produk,
      first_name,
      user_name,
      alamat,
      no_tlp_or_email,
      payment_type,
      price,
      items,
      shipping_cost,
      admin_fee,
      discount,
      voucher_code,
      id_user,
      id_alamat,
    } = body;

    if (!id_produk || !first_name || !alamat || !no_tlp_or_email || !price) {
      return NextResponse.json({ error: "Data checkout tidak lengkap." }, { status: 400 });
    }

    // Voucher divalidasi ulang di server (kode & diskon dari aplikasi tidak
    // dipercaya). Subtotal = harga produk saja, sebelum ongkir/biaya layanan.
    let voucherInfo = null;
    const kodeVoucher = String(voucher_code || "").trim().toUpperCase();
    if (kodeVoucher) {
      const subtotalProduk = (items || []).reduce(
        (acc, item) => acc + Math.round(Number(item.price) || 0) * (Number(item.qty) || 1),
        0
      );
      const hasilVoucher = await validateVoucher(pool, {
        kode: kodeVoucher,
        subtotal: subtotalProduk,
        ongkir: Math.round(Number(shipping_cost) || 0),
        id_user: Number(id_user) || null,
      });
      if (!hasilVoucher.ok) {
        return NextResponse.json({ error: hasilVoucher.error }, { status: 400 });
      }
      if (Math.abs(hasilVoucher.diskon - Math.round(Number(discount) || 0)) > 1) {
        return NextResponse.json(
          { error: "Diskon voucher berubah. Muat ulang checkout lalu coba lagi." },
          { status: 400 }
        );
      }
      voucherInfo = {
        id: hasilVoucher.voucher.id_voucher,
        kode: hasilVoucher.voucher.kode,
        diskon: hasilVoucher.diskon,
      };
    }

    // COD & e-wallet dibatasi Rp 5 juta (limit dari pemilik toko). Metode lain
    // (transfer bank, kartu, gateway bebas) tidak dibatasi.
    const LIMITED_METHODS = ["cod", "qris", "gopay"];
    if (LIMITED_METHODS.includes(payment_type) && Number(price) > 5_000_000) {
      return NextResponse.json(
        { error: "Pembayaran COD dan e-wallet maksimal Rp 5.000.000. Pilih transfer bank atau kartu." },
        { status: 400 }
      );
    }

    await connection.beginTransaction();

    // 1. Cek stok di detail_produk
    const pid = Number(id_produk);
    if (isNaN(pid)) throw new Error("ID produk tidak valid.");

    const [details] = await connection.query(
      `SELECT dp.id_detail_produk, dp.id_produk, dp.stok, dp.harga, p.nama
       FROM detail_produk dp
       LEFT JOIN produk p ON dp.id_produk = p.id_produk
       WHERE dp.id_detail_produk = ? OR dp.id_produk = ? 
       LIMIT 1 FOR UPDATE`,
      [pid, pid]
    );

    if (details.length === 0) {
      throw new Error(`Produk dengan ID ${pid} tidak ditemukan.`);
    }

    const detailRow = details[0];

    // Resolve semua baris pesanan ke detail_produk (multi-item). Item web
    // pengirim id_detail_produk; item mobile lama hanya kirim id/id_produk.
    const rawItems =
      Array.isArray(items) && items.length > 0
        ? items
        : [{ id: id_produk, name: detailRow.nama, price: Math.round(Number(price)), qty: 1 }];
    const orderItems = [];
    for (const it of rawItems) {
      const qty = Math.min(99, Math.max(1, Number(it.qty) || 1));
      const explicitDetail = Number(it.id_detail_produk) || null;
      const rawId = Number(it.id) || null;
      let itemRows = [];
      if (explicitDetail) {
        [itemRows] = await connection.query(
          `SELECT dp.id_detail_produk, dp.id_produk, dp.stok, dp.harga, p.nama
             FROM detail_produk dp
             LEFT JOIN produk p ON dp.id_produk = p.id_produk
            WHERE dp.id_detail_produk = ?
            LIMIT 1 FOR UPDATE`,
          [explicitDetail]
        );
      } else if (rawId) {
        [itemRows] = await connection.query(
          `SELECT dp.id_detail_produk, dp.id_produk, dp.stok, dp.harga, p.nama
             FROM detail_produk dp
             LEFT JOIN produk p ON dp.id_produk = p.id_produk
            WHERE dp.id_detail_produk = ? OR dp.id_produk = ?
            LIMIT 1 FOR UPDATE`,
          [rawId, rawId]
        );
      }
      if (itemRows.length === 0) {
        throw new Error(`Produk dengan ID ${explicitDetail || rawId || "-"} tidak ditemukan.`);
      }
      const row = itemRows[0];
      const harga = Math.round(Number(it.price ?? Number(row.harga || 0) * 1000000)) || 0;
      orderItems.push({
        id_detail_produk: row.id_detail_produk,
        nama: it.name || row.nama || "Produk",
        qty,
        harga,
        stok: Number(row.stok || 0),
      });
    }
    const id_detail_produk = detailRow.id_detail_produk;
    const order_id = `TRX-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    // 2. Generate Midtrans Snap Transaction
    let snapToken = null;
    let redirectUrl = null;

    if (payment_type !== "cod") {
      const snap = getSnapClient();
      const customerEmail = no_tlp_or_email.includes("@")
        ? no_tlp_or_email
        : `${(user_name || "customer").toLowerCase().replace(/[^a-z0-9]/g, "")}@example.com`;

      const gross_amount = Math.round(Number(price));

      // Susun item_details dan pastikan totalnya SAMA PERSIS dengan gross_amount (syarat Midtrans)
      let item_details = [];
      if (items && items.length > 0) {
        item_details = items.map((item, idx) => ({
          id: String(item.id || idx + 1).substring(0, 50),
          price: Math.round(Number(item.price)),
          quantity: Number(item.qty) || 1,
          name: String(item.name || detailRow.nama || "Produk").substring(0, 50),
        }));
      } else {
        item_details = [
          {
            id: String(id_detail_produk),
            price: gross_amount,
            quantity: 1,
            name: String(detailRow.nama || "Produk Purchase").substring(0, 50),
          },
        ];
      }

      // Hitung selisih antara gross_amount dan subtotal produk (ongkir, admin fee, diskon)
      const itemsSubtotal = item_details.reduce(
        (acc, item) => acc + item.price * (item.quantity || 1),
        0
      );
      const diff = gross_amount - itemsSubtotal;

      if (diff !== 0) {
        const shipping = Number(shipping_cost || 0);
        const admin = Number(admin_fee || 0);
        const disc = Number(discount || 0);

        if (shipping > 0) {
          item_details.push({
            id: "SHIPPING",
            price: Math.round(shipping),
            quantity: 1,
            name: "Biaya Pengiriman",
          });
        }
        if (admin > 0) {
          item_details.push({
            id: "ADMIN_FEE",
            price: Math.round(admin),
            quantity: 1,
            name: "Biaya Layanan",
          });
        }
        if (disc > 0) {
          item_details.push({
            id: "DISCOUNT",
            price: -Math.round(disc),
            quantity: 1,
            name: "Diskon Voucher",
          });
        }

        // Validasi selisih sisa agar tidak ada selisih sekecil apapun
        const currentSum = item_details.reduce(
          (acc, item) => acc + item.price * (item.quantity || 1),
          0
        );
        const remainingDiff = gross_amount - currentSum;

        if (remainingDiff !== 0) {
          item_details.push({
            id: remainingDiff > 0 ? "FEES" : "ADJUSTMENT",
            price: remainingDiff,
            quantity: 1,
            name: remainingDiff > 0 ? "Biaya Pengiriman / Lainnya" : "Potongan Diskon",
          });
        }
      }

      const snapParameter = {
        transaction_details: {
          order_id: order_id,
          gross_amount: gross_amount,
        },
        callbacks: {
          finish: "testreactnative://checkout",
        },
        // Jendela bayar Midtrans 30 menit (selaras dengan Pending lokal)
        expiry: {
          unit: "minutes",
          duration: 60,
        },
        item_details: item_details,
        customer_details: {
          first_name: String(first_name).substring(0, 50),
          email: customerEmail,
          phone: String(no_tlp_or_email).substring(0, 20),
          shipping_address: {
            first_name: String(first_name).substring(0, 50),
            address: String(alamat).substring(0, 200),
            phone: String(no_tlp_or_email).substring(0, 20),
          },
        },
      };

      // Tentukan payment filter spesifik jika ada
      let enabled_payments = undefined;
      if (payment_type === "qris") {
        enabled_payments = ["gopay", "other_qris", "qris"];
      } else if (payment_type === "gopay") {
        enabled_payments = ["gopay"];
      } else if (payment_type === "all" && Number(price) > 5_000_000) {
        // Aturan pemilik toko: COD & e-wallet maksimal Rp 5 juta. Gateway
        // "semua metode" tetap boleh, tapi tanpa channel e-wallet/QRIS.
        enabled_payments = [
          "bca_va",
          "bni_va",
          "bri_va",
          "cimb_va",
          "permata_va",
          "other_va",
          "echannel",
          "credit_card",
        ];
      } else if (payment_type === "bca") {
        enabled_payments = ["bca_va"];
      } else if (payment_type === "mandiri") {
        enabled_payments = ["echannel", "mandiri_va"];
      } else if (payment_type === "bri") {
        enabled_payments = ["bri_va"];
      } else if (payment_type === "credit_card") {
        enabled_payments = ["credit_card"];
      } else if (payment_type === "kredivo") {
        // Pay Later: hanya aktif bila channel BNPL sudah diaktifkan di
        // dashboard Midtrans; kalau belum, catch di bawah membuka semua metode.
        enabled_payments = ["kredivo"];
      } else if (payment_type === "akulaku") {
        enabled_payments = ["akulaku"];
      }

      let transaction;
      try {
        if (enabled_payments) {
          transaction = await snap.createTransaction({
            ...snapParameter,
            enabled_payments,
          });
        } else {
          transaction = await snap.createTransaction(snapParameter);
        }
      } catch (snapErr) {
        console.warn("[Midtrans] Channel spesifik gagal, membuka semua metode:", snapErr.message);
        transaction = await snap.createTransaction(snapParameter);
      }

      snapToken = transaction.token;
      redirectUrl = transaction.redirect_url;
    }

    // Validasi id_user & id_alamat DI ATAS SEBELUM query insert
    let validIdUser = null;
    const numUser = Number(id_user);
    if (id_user && !isNaN(numUser) && numUser > 0 && numUser <= 2147483647) {
      const [usr] = await connection.query(
        "SELECT id_user FROM user WHERE id_user = ? LIMIT 1",
        [numUser]
      );
      if (usr.length > 0) validIdUser = numUser;
    }
    if (!validIdUser) {
      return NextResponse.json(
        { error: "id_user tidak valid. Silakan login sebelum checkout." },
        { status: 400 }
      );
    }

    let validIdalamat = null;
    const numalamat = Number(id_alamat);
    if (id_alamat && !isNaN(numalamat) && numalamat > 0 && numalamat <= 2147483647) {
      const [addr] = await connection.query(
        "SELECT id_alamat FROM alamat_user WHERE id_alamat = ? LIMIT 1",
        [numalamat]
      );
      if (addr.length > 0) validIdalamat = numalamat;
    }

    // Hitung total quantity dari items
    const totalQty = orderItems.reduce((acc, i) => acc + i.qty, 0);

    // Cek & kurangi stok per varian (bukan hanya produk pertama).
    const qtyByIdDetail = new Map();
    for (const oi of orderItems) {
      qtyByIdDetail.set(oi.id_detail_produk, (qtyByIdDetail.get(oi.id_detail_produk) || 0) + oi.qty);
    }
    for (const oi of orderItems) {
      const dibutuhkan = qtyByIdDetail.get(oi.id_detail_produk);
      if (oi.stok < dibutuhkan) {
        throw new Error(
          `Stok produk "${oi.nama}" tidak cukup. Dibutuhkan: ${dibutuhkan}, Tersedia: ${oi.stok}`
        );
      }
    }
    for (const [idDetail, jumlah] of qtyByIdDetail) {
      await connection.query(
        "UPDATE detail_produk SET stok = GREATEST(0, stok - ?) WHERE id_detail_produk = ?",
        [jumlah, idDetail]
      );
    }

    // Klaim kuota voucher di dalam transaksi yang sama; gagal = batalkan order.
    if (voucherInfo) {
      const [voucherUpdate] = await connection.query(
        `UPDATE voucher SET terpakai = terpakai + 1
          WHERE id_voucher = ? AND aktif = 1
            AND (reset_harian = 1 OR kuota IS NULL OR terpakai < kuota)`,
        [voucherInfo.id]
      );
      if (voucherUpdate.affectedRows === 0) {
        throw new Error("Kuota voucher baru saja habis. Silakan coba tanpa voucher.");
      }
    }

    const [formResult] = await connection.query(
      `INSERT INTO form_transaksi (id_user, first_name, user_name, alamat, no_tlp_or_email) 
       VALUES (?, ?, ?, ?, ?)`,
      [
        validIdUser,
        String(first_name).substring(0, 50),
        String(user_name || "User").substring(0, 50),
        alamat,
        String(no_tlp_or_email).substring(0, 100),
      ]
    );

    const nowFormatted = jakartaNowSql();
    const snapMeta = Buffer.from(
      JSON.stringify({
        channel: payment_type === "cod" ? "cod" : "midtrans_snap",
        gross_amount: payment_type === "cod" ? 0 : Math.round(Number(price)),
        redirect_url: redirectUrl || null,
        created_at: nowFormatted,
        payment_type: payment_type || "all",
      }),
      "utf8"
    );
    const [bayarResult] = await connection.query(
      "INSERT INTO pembayaran (waktu_pembayaran, bukti_pembayaran) VALUES (?, ?)",
      [nowFormatted, snapMeta]
    );

    // Semua pesanan baru Pending. COD tidak punya tenggat bayar; admin yang
    // memindahkannya ke Process setelah barang diserahkan.
    const initialStatus = "Pending";
    const [trxResult] = await connection.query(
      `INSERT INTO transaksi (id_user, kode_transaksi, status, id_detail_produk, id_form, id_alamat, id_pembayaran, metode, qty, voucher, diskon) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        validIdUser,
        order_id,
        initialStatus,
        id_detail_produk,
        formResult.insertId,
        validIdalamat,
        bayarResult.insertId,
        payment_type || "all",
        totalQty,
        voucherInfo?.kode || null,
        voucherInfo?.diskon || 0,
      ]
    );

    // Simpan rincian semua item pesanan untuk riwayat/detail.
    for (const oi of orderItems) {
      await connection.query(
        "INSERT INTO order_item (id_transaksi, id_detail_produk, qty, harga) VALUES (?, ?, ?, ?)",
        [trxResult.insertId, oi.id_detail_produk, oi.qty, oi.harga]
      );
    }

    // Voucher harian: simpan klaim supaya pelanggan yang sama tidak bisa
    // memakainya dua kali di hari yang sama.
    if (voucherInfo && validIdUser) {
      await recordVoucherClaim(connection, {
        id_voucher: voucherInfo.id,
        id_user: validIdUser,
        id_transaksi: trxResult.insertId,
      });
    }

    await connection.commit();

    return NextResponse.json(
      {
        success: true,
        order_id,
        snapToken,
        redirectUrl,
        payment_type,
        metode: payment_type || "all",
        is_cod: payment_type === "cod",
        status: initialStatus,
      },
      { status: 201 }
    );
  } catch (error) {
    await connection.rollback();
    console.error("[POST /api/payment] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  } finally {
    connection.release();
  }
}

// ── GET: Cek status transaksi (selalu rekonsiliasi dengan Midtrans) ──
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const order_id = searchParams.get("order_id") || searchParams.get("kode_transaksi");

  if (!order_id) {
    return NextResponse.json({ error: "Parameter order_id wajib disertakan." }, { status: 400 });
  }

  const connection = await pool.getConnection();
  try {
    // Midtrans adalah sumber kebenaran. Status lunas tidak pernah diturunkan,
    // dan transaksi yang terlanjur Cancelled dipulihkan bila Midtrans
    // menyatakan settlement/capture.
    const synced = await syncTransaction(connection, order_id);

    if (!synced.found) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = synced.trx;

    // Bila ada sesi (web), hanya pemilik pesanan yang boleh membaca detail.
    // Tanpa sesi (mobile memanggil status dengan kode pesanan saja) perilaku
    // lama dipertahankan: kode transaksi berperan sebagai rahasia.
    const session = await getSessionUser(req);
    if (session && session.role !== "admin" && Number(trx.id_user) !== Number(session.id_user)) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      order_id,
      status: synced.status,
      paid: synced.paid,
      changed: synced.changed,
      midtrans_status: synced.midtrans_status,
      has_proof: synced.has_proof,
      waiting_review: synced.waiting_review,
      within_window: synced.within_window,
      is_cod: synced.is_cod === true,
      metode: trx.metode ?? null,
      // id_user hanya relevan untuk pemilik (sesi); jangan bocorkan tanpa sesi.
      ...(session ? { id_user: trx.id_user ?? null } : {}),
      nama_produk: trx.nama_produk,
      harga: trx.harga,
      waktu_pembayaran: trx.created_sql,
      payment_window_minutes: 60,
    });
  } catch (error) {
    console.error("[GET /api/payment] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  } finally {
    connection.release();
  }
}

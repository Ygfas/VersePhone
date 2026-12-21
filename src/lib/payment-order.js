import pool from "@/lib/db";
import { getSnapClient } from "@/lib/midtrans";
import { jakartaNowSql } from "@/lib/payment-sync";
import { validateVoucher, recordVoucherClaim } from "@/lib/voucher";

// Logika pesanan di /api/payment dipisah dari route handler supaya route
// tinggal mengurus HTTP (parsing request, commit/rollback, respons).

// Error yang aman ditampilkan ke pengguna (stok habis, voucher habis, dll).
// Error lain (SQL/jaringan) disamarkan jadi pesan umum dan dicatat di server.
export function errorPengguna(pesan) {
  const err = new Error(pesan);
  err.expose = true;
  return err;
}

async function validasiIdUser(connection, id_user) {
  const numUser = Number(id_user);
  if (id_user && !isNaN(numUser) && numUser > 0 && numUser <= 2147483647) {
    const [usr] = await connection.query("SELECT id_user FROM user WHERE id_user = ? LIMIT 1", [numUser]);
    if (usr.length > 0) return numUser;
  }
  return null;
}

async function validasiIdAlamat(connection, id_alamat) {
  const numalamat = Number(id_alamat);
  if (id_alamat && !isNaN(numalamat) && numalamat > 0 && numalamat <= 2147483647) {
    const [addr] = await connection.query("SELECT id_alamat FROM alamat_user WHERE id_alamat = ? LIMIT 1", [numalamat]);
    if (addr.length > 0) return numalamat;
  }
  return null;
}

// ── Manual upload bukti transfer (multipart/form-data) ──
export async function catatPesananManual(connection, data, file) {
  const { id_produk, id_detail_produk: idDetailInput, first_name, user_name, alamat, no_tlp_or_email, id_user, id_alamat } = data;

  if (!id_produk || !first_name || !user_name || !alamat || !no_tlp_or_email) {
    return { error: "Semua field wajib diisi.", status: 400 };
  }

  const pid = Number(idDetailInput || id_produk);
  const [detailRows] = await connection.query(
    `SELECT id_detail_produk, stok, harga FROM detail_produk 
     WHERE id_detail_produk = ? OR id_produk = ? 
     ORDER BY CASE WHEN id_detail_produk = ? THEN 0 ELSE 1 END
     LIMIT 1 FOR UPDATE`,
    [pid, pid, pid]
  );

  if (detailRows.length === 0 || detailRows[0].stok < 1) {
    throw errorPengguna("Stok produk sudah habis atau produk tidak ditemukan.");
  }
  const id_detail_produk = detailRows[0].id_detail_produk;
  const totalQty = 1; // Manual upload default qty = 1

  await connection.query(
    "UPDATE detail_produk SET stok = stok - ? WHERE id_detail_produk = ?",
    [totalQty, id_detail_produk]
  );

  const validIdUser = await validasiIdUser(connection, id_user);
  const validIdalamat = await validasiIdAlamat(connection, id_alamat);

  const [formResult] = await connection.query(
    `INSERT INTO form_transaksi (id_user, first_name, user_name, alamat, no_tlp_or_email) 
     VALUES (?, ?, ?, ?, ?)`,
    [validIdUser, first_name, user_name, alamat, no_tlp_or_email]
  );

  let buffer = Buffer.from("");
  if (file && typeof file.arrayBuffer === "function") {
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength > 0) buffer = Buffer.from(bytes);
  }

  const now = jakartaNowSql();
  const [bayarResult] = await connection.query(
    "INSERT INTO pembayaran (waktu_pembayaran, bukti_pembayaran) VALUES (?, ?)",
    [now, buffer]
  );

  const kode_transaksi = `TRX-${Date.now()}`;
  const hargaItem = Math.round(Number(detailRows[0].harga || 0) * 1000000);
  const [trxResult] = await connection.query(
    `INSERT INTO transaksi (id_user, kode_transaksi, status, id_detail_produk, id_form, id_alamat, id_pembayaran, total_bayar) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [validIdUser, kode_transaksi, "Pending", id_detail_produk, formResult.insertId, validIdalamat, bayarResult.insertId, hargaItem]
  );
  await connection.query(
    "INSERT INTO order_item (id_transaksi, id_detail_produk, qty, harga) VALUES (?, ?, ?, ?)",
    [trxResult.insertId, id_detail_produk, totalQty, hargaItem]
  );

  return { kode_transaksi };
}

// Susun item_details Midtrans supaya totalnya sama persis dengan gross_amount.
export function buatItemDetailsMidtrans({
  items,
  id_detail_produk,
  nama,
  gross_amount,
  shipping_cost = 0,
  admin_fee = 0,
  discount = 0,
}) {
  let item_details = [];
  if (items && items.length > 0) {
    item_details = items.map((item, idx) => ({
      id: String(item.id || idx + 1).substring(0, 50),
      price: Math.round(Number(item.price)),
      quantity: Number(item.qty) || 1,
      name: String(item.name || nama || "Produk").substring(0, 50),
    }));
  } else {
    item_details = [
      {
        id: String(id_detail_produk),
        price: gross_amount,
        quantity: 1,
        name: String(nama || "Produk Purchase").substring(0, 50),
      },
    ];
  }

  const itemsSubtotal = item_details.reduce((acc, item) => acc + item.price * (item.quantity || 1), 0);
  const diff = gross_amount - itemsSubtotal;

  if (diff !== 0) {
    const shipping = Number(shipping_cost || 0);
    const admin = Number(admin_fee || 0);
    const disc = Number(discount || 0);

    if (shipping > 0) {
      item_details.push({ id: "SHIPPING", price: Math.round(shipping), quantity: 1, name: "Biaya Pengiriman" });
    }
    if (admin > 0) {
      item_details.push({ id: "ADMIN_FEE", price: Math.round(admin), quantity: 1, name: "Biaya Layanan" });
    }
    if (disc > 0) {
      item_details.push({ id: "DISCOUNT", price: -Math.round(disc), quantity: 1, name: "Diskon Voucher" });
    }

    const currentSum = item_details.reduce((acc, item) => acc + item.price * (item.quantity || 1), 0);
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

  return item_details;
}

// Filter channel Midtrans berdasarkan metode yang dipilih pembeli.
export function enabledPaymentsUntuk(payment_type, price) {
  if (payment_type === "qris") return ["gopay", "other_qris", "qris"];
  if (payment_type === "gopay") return ["gopay"];
  if (payment_type === "all" && Number(price) > 5_000_000) {
    // COD & e-wallet maksimal Rp 5 juta: gateway "semua metode" tanpa e-wallet/QRIS.
    return [
      "bca_va",
      "bni_va",
      "bri_va",
      "cimb_va",
      "permata_va",
      "other_va",
      "echannel",
      "credit_card",
    ];
  }
  if (payment_type === "bca") return ["bca_va"];
  if (payment_type === "mandiri") return ["echannel", "mandiri_va"];
  if (payment_type === "bri") return ["bri_va"];
  if (payment_type === "credit_card") return ["credit_card"];
  // Pay Later: hanya aktif bila channel BNPL sudah diaktifkan di dashboard Midtrans;
  // kalau belum, catch di pemanggil membuka semua metode.
  if (payment_type === "kredivo") return ["kredivo"];
  if (payment_type === "akulaku") return ["akulaku"];
  return undefined;
}

// ── Midtrans Payment Gateway Flow (application/json) ──
export async function prosesPesananGateway(connection, body) {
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
    return { error: "Data checkout tidak lengkap.", status: 400 };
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
      return { error: hasilVoucher.error, status: 400 };
    }
    if (Math.abs(hasilVoucher.diskon - Math.round(Number(discount) || 0)) > 1) {
      return { error: "Diskon voucher berubah. Muat ulang checkout lalu coba lagi.", status: 400 };
    }
    voucherInfo = {
      id: hasilVoucher.voucher.id_voucher,
      kode: hasilVoucher.voucher.kode,
      diskon: hasilVoucher.diskon,
    };
  }

  // COD & e-wallet dibatasi Rp 5 juta (limit dari pemilik toko).
  const LIMITED_METHODS = ["cod", "qris", "gopay"];
  if (LIMITED_METHODS.includes(payment_type) && Number(price) > 5_000_000) {
    return {
      error: "Pembayaran COD dan e-wallet maksimal Rp 5.000.000. Pilih transfer bank atau kartu.",
      status: 400,
    };
  }

  // 1. Cek stok di detail_produk
  const pid = Number(id_produk);
  if (isNaN(pid)) throw errorPengguna("ID produk tidak valid.");

  const [details] = await connection.query(
    `SELECT dp.id_detail_produk, dp.id_produk, dp.stok, dp.harga, p.nama
     FROM detail_produk dp
     LEFT JOIN produk p ON dp.id_produk = p.id_produk
     WHERE dp.id_detail_produk = ? OR dp.id_produk = ? 
     LIMIT 1 FOR UPDATE`,
    [pid, pid]
  );

  if (details.length === 0) {
    throw errorPengguna(`Produk dengan ID ${pid} tidak ditemukan.`);
  }

  const detailRow = details[0];

  // Resolve semua baris pesanan ke detail_produk (multi-item). Item web
  // mengirim id_detail_produk; item mobile lama hanya kirim id/id_produk.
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
      throw errorPengguna(`Produk dengan ID ${explicitDetail || rawId || "-"} tidak ditemukan.`);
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
  // Varian yang tersimpan di transaksi harus varian yang benar-benar dibeli
  // (items[0].id_detail_produk), bukan baris detail_produk pertama dari produk.
  const id_detail_produk = orderItems[0]?.id_detail_produk ?? detailRow.id_detail_produk;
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
    const item_details = buatItemDetailsMidtrans({
      items,
      id_detail_produk,
      nama: detailRow.nama,
      gross_amount,
      shipping_cost,
      admin_fee,
      discount,
    });

    const snapParameter = {
      transaction_details: { order_id, gross_amount },
      callbacks: { finish: "testreactnative://checkout" },
      // Jendela bayar Midtrans 60 menit (selaras dengan Pending lokal)
      expiry: { unit: "minutes", duration: 60 },
      item_details,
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

    const enabled_payments = enabledPaymentsUntuk(payment_type, price);
    let transaction;
    try {
      transaction = enabled_payments
        ? await snap.createTransaction({ ...snapParameter, enabled_payments })
        : await snap.createTransaction(snapParameter);
    } catch (snapErr) {
      console.warn("[Midtrans] Channel spesifik gagal, membuka semua metode:", snapErr.message);
      transaction = await snap.createTransaction(snapParameter);
    }

    snapToken = transaction.token;
    redirectUrl = transaction.redirect_url;
  }

  // Validasi id_user & id_alamat sebelum insert
  const validIdUser = await validasiIdUser(connection, id_user);
  if (!validIdUser) {
    return { error: "id_user tidak valid. Silakan login sebelum checkout.", status: 400 };
  }
  const validIdalamat = await validasiIdAlamat(connection, id_alamat);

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
      throw errorPengguna(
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
      throw errorPengguna("Kuota voucher baru saja habis. Silakan coba tanpa voucher.");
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
    `INSERT INTO transaksi (id_user, kode_transaksi, status, id_detail_produk, id_form, id_alamat, id_pembayaran, metode, qty, voucher, diskon, total_bayar) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      Math.round(Number(price)) || 0,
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

  return {
    data: {
      success: true,
      order_id,
      snapToken,
      redirectUrl,
      payment_type,
      metode: payment_type || "all",
      is_cod: payment_type === "cod",
      status: initialStatus,
    },
  };
}

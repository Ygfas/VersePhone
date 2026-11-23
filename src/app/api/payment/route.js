import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSnapClient } from "@/lib/midtrans";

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

      if (!id_produk || !first_name || !user_name || !alamat || !no_tlp_or_email) {
        return NextResponse.json({ error: "Semua field wajib diisi." }, { status: 400 });
      }

      await connection.beginTransaction();

      const pid = Number(id_produk);
      const [detailRows] = await connection.query(
        `SELECT id_detail_produk, stok FROM detail_produk 
         WHERE id_detail_produk = ? OR id_produk = ? 
         LIMIT 1 FOR UPDATE`,
        [pid, pid]
      );

      if (detailRows.length === 0 || detailRows[0].stok < 1) {
        throw new Error("Stok produk sudah habis atau produk tidak ditemukan.");
      }
      const id_detail_produk = detailRows[0].id_detail_produk;

      await connection.query("UPDATE detail_produk SET stok = stok - 1 WHERE id_detail_produk = ?", [id_detail_produk]);

      const [formResult] = await connection.query(
        "INSERT INTO form_transaksi (first_name, user_name, alamat, no_tlp_or_email) VALUES (?, ?, ?, ?)",
        [first_name, user_name, alamat, no_tlp_or_email]
      );

      let buffer = Buffer.from("");
      if (file && typeof file.arrayBuffer === "function") {
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength > 0) {
          buffer = Buffer.from(bytes);
        }
      }

      const now = new Date().toISOString().slice(0, 19).replace("T", " ");
      const [bayarResult] = await connection.query(
        "INSERT INTO pembayaran (waktu_pembayaran, bukti_pembayaran) VALUES (?, ?)",
        [now, buffer]
      );

      const kode_transaksi = `TRX-${Date.now()}`;
      await connection.query(
        `INSERT INTO transaksi (kode_transaksi, status, id_detail_produk, id_form, id_pembayaran) VALUES (?, ?, ?, ?, ?)`,
        [kode_transaksi, "Pending", id_detail_produk, formResult.insertId, bayarResult.insertId]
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
      id_user,
      id_alamat,
    } = body;

    if (!id_produk || !first_name || !alamat || !no_tlp_or_email || !price) {
      return NextResponse.json({ error: "Data checkout tidak lengkap." }, { status: 400 });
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
    if (detailRow.stok < 1) {
      throw new Error(`Stok produk "${detailRow.nama || pid}" sudah habis.`);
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
      } else if (payment_type === "bca") {
        enabled_payments = ["bca_va"];
      } else if (payment_type === "mandiri") {
        enabled_payments = ["echannel", "mandiri_va"];
      } else if (payment_type === "bri") {
        enabled_payments = ["bri_va"];
      } else if (payment_type === "credit_card") {
        enabled_payments = ["credit_card"];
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

    // 3. Database Operations: kurangi stok & simpan transaksi
    await connection.query(
      "UPDATE detail_produk SET stok = GREATEST(0, stok - 1) WHERE id_detail_produk = ?",
      [id_detail_produk]
    );

    const [formResult] = await connection.query(
      `INSERT INTO form_transaksi (id_user, first_name, user_name, alamat, no_tlp_or_email) 
       VALUES (?, ?, ?, ?, ?)`,
      [
        id_user || null,
        String(first_name).substring(0, 50),
        String(user_name || "User").substring(0, 50),
        alamat,
        String(no_tlp_or_email).substring(0, 100),
      ]
    );

    const nowFormatted = new Date().toISOString().slice(0, 19).replace("T", " ");
    const [bayarResult] = await connection.query(
      "INSERT INTO pembayaran (waktu_pembayaran) VALUES (?)",
      [nowFormatted]
    );

    // Validasi id_alamat agar sesuai batas INT(11) dan foreign key alamat_user
    let validIdAlamat = null;
    const numAlamat = Number(id_alamat);
    if (id_alamat && !isNaN(numAlamat) && numAlamat > 0 && numAlamat <= 2147483647) {
      const [addr] = await connection.query("SELECT id_alamat FROM alamat_user WHERE id_alamat = ? LIMIT 1", [numAlamat]);
      if (addr.length > 0) validIdAlamat = numAlamat;
    }

    // Initial status: 'Pending' (atau 'Process' jika COD)
    const initialStatus = payment_type === "cod" ? "Process" : "Pending";
    await connection.query(
      `INSERT INTO transaksi (id_user, kode_transaksi, status, id_detail_produk, id_form, id_alamat, id_pembayaran) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id_user || null,
        order_id,
        initialStatus,
        id_detail_produk,
        formResult.insertId,
        validIdAlamat,
        bayarResult.insertId,
      ]
    );

    await connection.commit();

    return NextResponse.json(
      {
        success: true,
        order_id,
        snapToken,
        redirectUrl,
        payment_type,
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

// ── GET: Cek status transaksi ──
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const order_id = searchParams.get("order_id") || searchParams.get("kode_transaksi");

  if (!order_id) {
    return NextResponse.json({ error: "Parameter order_id wajib disertakan." }, { status: 400 });
  }

  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query(
      `SELECT t.id_transaksi, t.kode_transaksi, t.status, pem.waktu_pembayaran,
              dp.id_detail_produk, p.nama as nama_produk, dp.harga
       FROM transaksi t
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       LEFT JOIN produk p ON dp.id_produk = p.id_produk
       WHERE t.kode_transaksi = ?
       LIMIT 1`,
      [order_id]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    const trx = rows[0];

    // Jika status masih Pending, sinkronkan langsung dengan Midtrans API
    if (trx.status === "Pending") {
      try {
        const snap = getSnapClient();
        const midtransRes = await snap.transaction.status(order_id);
        const transaction_status = midtransRes.transaction_status;
        const fraud_status = midtransRes.fraud_status;

        let newStatus = trx.status;
        if (transaction_status === "capture") {
          if (fraud_status === "accept") newStatus = "Success";
        } else if (transaction_status === "settlement") {
          newStatus = "Success";
        } else if (["cancel", "deny", "expire"].includes(transaction_status)) {
          newStatus = "Cancelled";
        }

        if (newStatus !== trx.status) {
          const nowFormatted = new Date().toISOString().slice(0, 19).replace("T", " ");
          await connection.query("UPDATE transaksi SET status = ? WHERE kode_transaksi = ?", [
            newStatus,
            order_id,
          ]);
          await connection.query(
            "UPDATE pembayaran p JOIN transaksi t ON p.id_pembayaran = t.id_pembayaran SET p.waktu_pembayaran = ? WHERE t.kode_transaksi = ?",
            [nowFormatted, order_id]
          );

          // Kembalikan stok jika batal
          if (newStatus === "Cancelled" && trx.id_detail_produk) {
            await connection.query(
              "UPDATE detail_produk SET stok = stok + 1 WHERE id_detail_produk = ?",
              [trx.id_detail_produk]
            );
          }

          trx.status = newStatus;
        }
      } catch (midtransErr) {
        // Transaksi belum dibayar atau belum masuk Core API Midtrans
        console.log(`[GET /api/payment] Status sync for ${order_id}:`, midtransErr.message);
      }
    }

    return NextResponse.json({
      success: true,
      order_id: trx.kode_transaksi,
      status: trx.status,
      nama_produk: trx.nama_produk,
      harga: trx.harga,
      waktu_pembayaran: trx.waktu_pembayaran,
    });
  } catch (error) {
    console.error("[GET /api/payment] Error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  } finally {
    connection.release();
  }
}

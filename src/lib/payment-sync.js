import { getSnapClient } from "./midtrans.js";

/**
 * Satu sumber kebenaran untuk status pembayaran.
 *
 * Latar belakang bug: `pembayaran.waktu_pembayaran` ditulis memakai
 * `new Date().toISOString()` (UTC) lalu dibaca dengan `new Date(...)`
 * (waktu lokal server, WIB = UTC+7). Akibatnya order yang baru dibuat
 * langsung dianggap berumur 7 jam sehingga pengecekan "kadaluarsa 60 menit"
 * menandai transaksi Cancelled SEBELUM sempat bertanya ke Midtrans.
 * Setelah Cancelled, sinkronisasi ke Midtrans tidak pernah dijalankan lagi,
 * jadi DB tetap Cancelled walaupun dashboard Midtrans sudah "Penyelesaian".
 *
 * Perbaikan:
 * 1. Waktu dibuat order diambil dari `kode_transaksi` (TRX-<epoch-ms>-xxxx),
 *    jadi bebas zona waktu sama sekali.
 * 2. Midtrans selalu ditanya lebih dulu dan menjadi penentu utama.
 * 3. Status lunas tidak pernah diturunkan.
 * 4. Stok hanya dikembalikan/dikurangi saat status benar-benar berubah.
 */

export const PAYMENT_WINDOW_MS = 60 * 60 * 1000;

export const PAID_STATUSES = new Set(["Process", "Shipped", "Delivered", "Success"]);
export const SYNCABLE_STATUSES = new Set(["Pending", "Cancelled"]);

const JAKARTA_TZ = "Asia/Jakarta";
const JAKARTA_OFFSET = "+07:00";

const sqlDateTimeFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: JAKARTA_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Waktu sekarang dalam format DATETIME MySQL menurut zona Asia/Jakarta. */
export function jakartaNowSql(date = new Date()) {
  const parts = sqlDateTimeFormatter.formatToParts(date);
  const pick = (type) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick(
    "minute"
  )}:${pick("second")}`;
}

/** Ubah DATETIME MySQL (waktu Jakarta) menjadi epoch ms. */
export function sqlToEpochMs(value) {
  if (!value) return NaN;
  if (value instanceof Date) return value.getTime();
  const text = String(value).trim();
  if (!text) return NaN;
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return Date.parse(text);
  const normalized = text.replace(" ", "T").slice(0, 19);
  return Date.parse(`${normalized}${JAKARTA_OFFSET}`);
}

/**
 * Waktu order dibuat. Sumber paling akurat: epoch milidetik di kode transaksi.
 * Fallback: kolom waktu_pembayaran (dianggap waktu Jakarta).
 */
export function orderCreatedAtMs(kodeTransaksi, fallbackSql) {
  const match = /^TRX-(\d{10,14})/.exec(String(kodeTransaksi || ""));
  if (match) {
    const ms = Number(match[1]);
    // 2020-09-13 .. 2096 -> masih masuk akal sebagai epoch ms
    if (ms > 1_600_000_000_000 && ms < 4_000_000_000_000) return ms;
  }
  return sqlToEpochMs(fallbackSql);
}

/** Cek apakah isi kolom bukti_pembayaran berupa gambar (bukan JSON Snap). */
export function isImageBlob(value) {
  if (!value) return false;
  const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
  if (buf.length < 12) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // PNG
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return true; // GIF
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return true;
  return false;
}

/** Deteksi gambar dari potongan HEX (HEX(SUBSTRING(blob,1,4))). */
export function isImageHex(hex) {
  if (!hex) return false;
  const h = String(hex).toUpperCase();
  return (
    h.startsWith("FFD8FF") ||
    h.startsWith("89504E47") ||
    h.startsWith("474946") ||
    h.startsWith("52494646")
  );
}

export function imageMimeFromBuffer(value) {
  const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50) return "image/png";
  if (buf[0] === 0x47 && buf[1] === 0x49) return "image/gif";
  if (buf.toString("ascii", 0, 4) === "RIFF") return "image/webp";
  return "application/octet-stream";
}

/** Baca meta JSON yang tersimpan di kolom bukti_pembayaran (khusus order Snap). */
export function readPaymentMeta(value) {
  if (!value) return {};
  const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
  if (isImageBlob(buf)) return {};
  try {
    const text = buf.toString("utf8").trim();
    if (!text.startsWith("{")) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function isMidtransNotFound(error) {
  const code =
    error?.httpStatusCode ||
    error?.ApiResponse?.status_code ||
    error?.statusCode ||
    null;
  if (Number(code) === 404) return true;
  const message = String(error?.message || "");
  return /404|not found|doesn'?t exist|tidak ditemukan/i.test(message);
}

/**
 * Sinkronkan satu transaksi dengan Midtrans.
 * @returns {Promise<{found:boolean,status:string|null,paid:boolean,changed:boolean,
 *   midtrans_status:string|null,has_proof:boolean,waiting_review:boolean,
 *   within_window:boolean,trx:object|null}>}
 */
export async function syncTransaction(connection, orderId) {
  const [rows] = await connection.query(
    `SELECT t.id_transaksi, t.id_user, t.kode_transaksi, t.status,
            t.id_detail_produk, t.id_pembayaran, t.metode,
            DATE_FORMAT(pem.waktu_pembayaran, '%Y-%m-%d %H:%i:%s') AS created_sql,
            pem.bukti_pembayaran,
            dp.harga,
            p.nama AS nama_produk
       FROM transaksi t
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
       LEFT JOIN detail_produk dp ON t.id_detail_produk = dp.id_detail_produk
       LEFT JOIN produk p ON dp.id_produk = p.id_produk
      WHERE t.kode_transaksi = ?
      LIMIT 1`,
    [orderId]
  );

  if (rows.length === 0) {
    return {
      found: false,
      status: null,
      paid: false,
      changed: false,
      midtrans_status: null,
      has_proof: false,
      waiting_review: false,
      within_window: false,
      trx: null,
    };
  }

  const trx = rows[0];
  const isCod = String(trx.metode || "") === "cod";
  const hasProof = isImageBlob(trx.bukti_pembayaran);
  const createdAtMs = orderCreatedAtMs(orderId, trx.created_sql);
  const withinWindow = Number.isFinite(createdAtMs)
    ? Date.now() - createdAtMs <= PAYMENT_WINDOW_MS
    : true;

  const result = {
    found: true,
    status: trx.status,
    paid: PAID_STATUSES.has(trx.status),
    changed: false,
    midtrans_status: null,
    has_proof: hasProof,
    waiting_review: hasProof && !PAID_STATUSES.has(trx.status),
    within_window: isCod ? false : withinWindow,
    is_cod: isCod,
    trx,
  };

  // COD tidak punya transaksi Midtrans dan tidak punya tenggat bayar: statusnya
  // hanya berubah lewat admin (Pending -> Process). Tanpa guard ini sync akan
  // menandainya Cancelled setelah 60 menit karena Midtrans membalas 404.
  if (isCod) return result;

  // Status lunas bersifat final: jangan pernah ditimpa.
  if (result.paid) return result;

  let midtrans = null;
  let midtransMissing = false;
  try {
    const snap = getSnapClient();
    midtrans = await snap.transaction.status(orderId);
  } catch (error) {
    midtransMissing = isMidtransNotFound(error);
    console.warn(
      `[payment-sync] status Midtrans ${orderId} tidak tersedia:`,
      error?.message || error
    );
  }

  let next = trx.status;

  if (midtrans) {
    const ts = midtrans.transaction_status;
    const fraud = midtrans.fraud_status;
    result.midtrans_status = ts || null;

    if (ts === "settlement") {
      next = "Process";
    } else if (ts === "capture") {
      next = fraud === "challenge" ? "Pending" : "Process";
    } else if (["deny", "cancel", "expire", "failure"].includes(ts)) {
      next = "Cancelled";
    } else if (ts === "pending") {
      next = withinWindow ? "Pending" : "Cancelled";
    }
  } else if (midtransMissing) {
    // Tidak ada jejak di Midtrans (mis. COD / gagal membuat Snap).
    next = withinWindow ? "Pending" : "Cancelled";
  } else {
    // Gangguan jaringan / Midtrans down: jangan ubah apa pun.
    return result;
  }

  if (next === trx.status) return result;

  // Optimistic update: hanya berubah kalau status lama masih sama.
  const [update] = await connection.query(
    "UPDATE transaksi SET status = ? WHERE kode_transaksi = ? AND status = ?",
    [next, orderId, trx.status]
  );

  if (update.affectedRows === 0) {
    const [again] = await connection.query(
      "SELECT status FROM transaksi WHERE kode_transaksi = ? LIMIT 1",
      [orderId]
    );
    result.status = again[0]?.status ?? trx.status;
    result.paid = PAID_STATUSES.has(result.status);
    result.waiting_review = hasProof && !PAID_STATUSES.has(result.status);
    return result;
  }

  // Penyesuaian stok hanya sekali, tepat pada perubahan status.
  // Cancelled = stok dikembalikan; keluar dari Cancelled = stok dipesan lagi.
  if (trx.id_detail_produk) {
    if (next === "Cancelled" && trx.status !== "Cancelled") {
      await connection.query(
        "UPDATE detail_produk SET stok = stok + 1 WHERE id_detail_produk = ?",
        [trx.id_detail_produk]
      );
    } else if (next !== "Cancelled" && trx.status === "Cancelled") {
      await connection.query(
        "UPDATE detail_produk SET stok = GREATEST(0, stok - 1) WHERE id_detail_produk = ?",
        [trx.id_detail_produk]
      );
    }
  }

  result.status = next;
  result.changed = true;
  result.paid = PAID_STATUSES.has(next);
  result.waiting_review = hasProof && !PAID_STATUSES.has(next);

  console.info(
    `[payment-sync] ${orderId}: ${trx.status} -> ${next} (midtrans=${
      result.midtrans_status || "n/a"
    })`
  );

  return result;
}

/**
 * Rekonsiliasi banyak transaksi sekaligus (untuk aplikasi mobile).
 * Hanya menyentuh transaksi yang masih Pending / Cancelled.
 */
export async function reconcileTransactions(
  connection,
  { id_user, order_ids, limit = 25 } = {}
) {
  const max = Math.max(1, Math.min(50, Number(limit) || 25));
  const conditions = ["t.status IN ('Pending', 'Cancelled')"];
  const params = [];

  if (Array.isArray(order_ids) && order_ids.length > 0) {
    const ids = order_ids
      .map((value) => String(value || "").trim())
      .filter(Boolean)
      .slice(0, max);
    if (ids.length === 0) return [];
    conditions.push(`t.kode_transaksi IN (${ids.map(() => "?").join(",")})`);
    params.push(...ids);
  } else if (id_user && !isNaN(Number(id_user))) {
    conditions.push("t.id_user = ?");
    params.push(Number(id_user));
  } else {
    return [];
  }

  const [rows] = await connection.query(
    `SELECT t.kode_transaksi
       FROM transaksi t
      WHERE ${conditions.join(" AND ")}
      ORDER BY t.id_transaksi DESC
      LIMIT ${max}`,
    params
  );

  const results = [];
  for (const row of rows) {
    const orderId = row.kode_transaksi;
    // Hanya order < 7 hari: Midtrans menyimpan transaksi sandbox cukup lama,
    // tapi kita tidak perlu memanggil API untuk order lama.
    const [meta] = await connection.query(
      "SELECT DATE_FORMAT(pem.waktu_pembayaran, '%Y-%m-%d %H:%i:%s') AS created_sql FROM transaksi t LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran WHERE t.kode_transaksi = ? LIMIT 1",
      [orderId]
    );
    const createdAtMs = orderCreatedAtMs(orderId, meta[0]?.created_sql);
    if (Number.isFinite(createdAtMs) && Date.now() - createdAtMs > 7 * 24 * 60 * 60 * 1000) {
      continue;
    }

    try {
      const synced = await syncTransaction(connection, orderId);
      results.push({
        order_id: orderId,
        status: synced.status,
        changed: synced.changed,
        midtrans_status: synced.midtrans_status,
      });
    } catch (error) {
      results.push({ order_id: orderId, error: error?.message || "sync gagal" });
    }
  }

  return results;
}

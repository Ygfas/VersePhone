/**
 * Rekonsiliasi status pembayaran dengan Midtrans.
 *
 * Gunakan untuk memperbaiki baris lama yang terlanjur "Cancelled" padahal
 * di dashboard Midtrans sudah "Penyelesaian" (settlement).
 *
 *   node scripts/reconcile-payments.mjs            # perbaiki
 *   node scripts/reconcile-payments.mjs --dry-run  # lihat saja
 *
 * Aman dijalankan berulang: status lunas tidak pernah diturunkan dan stok
 * hanya disesuaikan saat status benar-benar berubah.
 */
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";
import midtransClient from "midtrans-client";

const JAKARTA_OFFSET = "+07:00";
const PAYMENT_WINDOW_MS = 60 * 60 * 1000;
const PAID = new Set(["Process", "Shipped", "Delivered", "Success"]);
const DRY_RUN = process.argv.includes("--dry-run");

function loadEnv() {
  const file = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    if (process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}

function sqlToEpochMs(value) {
  if (!value) return NaN;
  return Date.parse(`${String(value).replace(" ", "T").slice(0, 19)}${JAKARTA_OFFSET}`);
}

function createdAtMs(kode, fallbackSql) {
  const match = /^TRX-(\d{10,14})/.exec(String(kode || ""));
  if (match) {
    const ms = Number(match[1]);
    if (ms > 1_600_000_000_000 && ms < 4_000_000_000_000) return ms;
  }
  return sqlToEpochMs(fallbackSql);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  loadEnv();

  const serverKey = process.env.MIDTRANS_SERVER_KEY || "";
  const clientKey = process.env.MIDTRANS_CLIENT_KEY || "";

  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY tidak ditemukan di .env");
  }

  const snap = new midtransClient.Snap({
    isProduction: serverKey.startsWith("Mid-"),
    serverKey,
    clientKey,
  });

  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST || "localhost",
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE || "db_versephone",
  });

  const [rows] = await connection.query(
    `SELECT t.id_transaksi, t.kode_transaksi, t.status, t.id_detail_produk,
            DATE_FORMAT(pem.waktu_pembayaran, '%Y-%m-%d %H:%i:%s') AS created_sql
       FROM transaksi t
       LEFT JOIN pembayaran pem ON t.id_pembayaran = pem.id_pembayaran
      WHERE t.status IN ('Pending', 'Cancelled')
      ORDER BY t.id_transaksi DESC
      LIMIT 300`
  );

  console.log(`Ditemukan ${rows.length} transaksi Pending/Cancelled.`);
  if (DRY_RUN) console.log("Mode DRY RUN: tidak ada perubahan yang disimpan.\n");

  let changed = 0;
  let failed = 0;

  for (const row of rows) {
    const kode = row.kode_transaksi;
    const withinWindow = Date.now() - createdAtMs(kode, row.created_sql) <= PAYMENT_WINDOW_MS;

    let midtrans = null;
    let missing = false;

    try {
      midtrans = await snap.transaction.status(kode);
      await sleep(120);
    } catch (error) {
      const message = String(error?.message || "");
      missing = /404|not found|doesn'?t exist|tidak ditemukan/i.test(message);
      console.log(`${kode} | DB=${row.status} | Midtrans: ${message}`);
    }

    let next = row.status;

    if (midtrans) {
      const ts = midtrans.transaction_status;
      const fraud = midtrans.fraud_status;
      if (ts === "settlement") next = "Process";
      else if (ts === "capture") next = fraud === "challenge" ? "Pending" : "Process";
      else if (["deny", "cancel", "expire", "failure"].includes(ts)) next = "Cancelled";
      else if (ts === "pending") next = withinWindow ? "Pending" : "Cancelled";

      console.log(
        `${kode} | DB=${row.status} -> ${next} | midtrans=${ts}${fraud ? `/${fraud}` : ""}`
      );
    } else if (missing) {
      next = withinWindow ? "Pending" : "Cancelled";
      console.log(`${kode} | DB=${row.status} -> ${next} | tidak ada di Midtrans`);
    } else {
      failed += 1;
      continue;
    }

    if (next === row.status) continue;

    changed += 1;
    if (DRY_RUN) continue;

    await connection.query(
      "UPDATE transaksi SET status = ? WHERE kode_transaksi = ? AND status = ?",
      [next, kode, row.status]
    );

    if (row.id_detail_produk) {
      if (next === "Cancelled") {
        await connection.query(
          "UPDATE detail_produk SET stok = stok + 1 WHERE id_detail_produk = ?",
          [row.id_detail_produk]
        );
      } else if (next === "Process" && row.status === "Cancelled") {
        await connection.query(
          "UPDATE detail_produk SET stok = GREATEST(0, stok - 1) WHERE id_detail_produk = ?",
          [row.id_detail_produk]
        );
      }
    }
  }

  await connection.end();

  console.log(
    `\nSelesai. ${changed} transaksi ${DRY_RUN ? "akan" : "sudah"} diperbarui, ${failed} gagal dicek.`
  );
}

main().catch((error) => {
  console.error("Rekonsiliasi gagal:", error);
  process.exit(1);
});

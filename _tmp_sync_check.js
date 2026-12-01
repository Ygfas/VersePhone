const midtransClient = require("midtrans-client");
const mysql = require("mysql2/promise");

const snap = new midtransClient.Snap({
  isProduction: false,
  serverKey: "SB-Mid-server-ZTM0-aoX6d1E8srjtlvz3V3q",
  clientKey: "Mid-client-sqsEjyXI3X-fN-nd",
});

(async () => {
  const c = await mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "",
    database: "db_versephone",
  });

  const [rows] = await c.query(
    `SELECT id_transaksi, id_user, kode_transaksi, status
     FROM transaksi
     WHERE kode_transaksi LIKE 'TRX-17955%'
     ORDER BY id_transaksi DESC
     LIMIT 25`
  );

  for (const r of rows) {
    try {
      const m = await snap.transaction.status(r.kode_transaksi);
      console.log(
        [
          r.id_transaksi,
          r.kode_transaksi,
          `DB=${r.status}`,
          `id_user=${r.id_user}`,
          `MT=${m.transaction_status}`,
          `fraud=${m.fraud_status || "-"}`,
          `gross=${m.gross_amount}`,
        ].join(" | ")
      );
    } catch (e) {
      console.log(
        [
          r.id_transaksi,
          r.kode_transaksi,
          `DB=${r.status}`,
          `id_user=${r.id_user}`,
          `MT_ERR=${e.message}`,
        ].join(" | ")
      );
    }
  }

  const [forms] = await c.query(
    `SELECT id_form, id_user, first_name, user_name, no_tlp_or_email
     FROM form_transaksi
     ORDER BY id_form DESC
     LIMIT 15`
  );
  console.log("=== form_transaksi ===");
  console.table(forms);
  await c.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

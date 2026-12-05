import mysql from "mysql2/promise";

const c = await mysql.createConnection({
  host: (process.env.MYSQL_HOST || "").trim(),
  user: (process.env.MYSQL_USER || "").trim(),
  password: (process.env.MYSQL_PASSWORD || "").trim(),
  database: (process.env.MYSQL_DATABASE || "").trim(),
});

const [tables] = await c.query("SHOW TABLES");
const names = tables.map((r) => Object.values(r)[0]);
console.log("TABLES:", names.join(", "));

for (const name of names) {
  if (/carousel|review|rating|ulasan|banner|testimoni/i.test(name)) {
    const [d] = await c.query("SHOW CREATE TABLE `" + name + "`");
    console.log("\n=== " + name + " ===\n" + d[0]["Create Table"]);
    const [n] = await c.query("SELECT COUNT(*) c FROM `" + name + "`");
    console.log("rows:", n[0].c);
    const [sample] = await c.query("SELECT * FROM `" + name + "` LIMIT 3");
    console.log("sample:", JSON.stringify(sample).slice(0, 600));
  }
}

// produk: kolom penting untuk join review
const [p] = await c.query("SHOW COLUMNS FROM produk");
console.log("\nproduk columns:", p.map((x) => x.Field).join(", "));
const [u] = await c.query("SHOW COLUMNS FROM user");
console.log("user columns:", u.map((x) => x.Field).join(", "));

await c.end();

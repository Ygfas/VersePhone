import mysql from "mysql2/promise";
import { dbConfig } from "@/lib/db-config";

const pool = mysql.createPool(dbConfig());

// Fungsi untuk mengetes koneksi
export async function testConnection() {
  try {
    const connection = await pool.getConnection();
    connection.release(); // Lepaskan koneksi kembali ke pool
    return true;
  } catch (error) {
    console.error("❌ Gagal terhubung ke database:", error.message);
    return false;
  }
}

export default pool;

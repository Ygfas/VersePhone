import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { getSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

async function ringkasan() {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS total, ROUND(AVG(rating), 1) AS rata_rata FROM review_aplikasi"
  );
  return {
    average: rows[0].total > 0 ? Number(rows[0].rata_rata) : 0,
    count: Number(rows[0].total),
  };
}

export async function GET(request) {
  try {
    const [rows] = await pool.query(
      `SELECT r.id_review, r.id_user, r.rating, r.komentar, r.created_at, u.username
       FROM review_aplikasi r
       JOIN user u ON u.id_user = r.id_user
       ORDER BY r.created_at DESC, r.id_review DESC
       LIMIT 100`
    );
    const session = await getSessionUser(request).catch(() => null);
    const mine = session
      ? rows.find((r) => r.id_user === session.id_user) || null
      : null;
    return NextResponse.json(
      { summary: await ringkasan(), reviews: rows, mine },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal mengambil ulasan aplikasi.", details: error.message },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const rating = Number(body.rating);
    const komentar = String(body.komentar || "").trim().slice(0, 1000);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: "Rating harus 1 sampai 5 bintang." }, { status: 400 });
    }

    await pool.query(
      `INSERT INTO review_aplikasi (id_user, rating, komentar)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE rating = VALUES(rating), komentar = VALUES(komentar)`,
      [session.id_user, rating, komentar || null]
    );

    return NextResponse.json(
      { message: "Terima kasih atas penilaian Anda.", summary: await ringkasan() },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "Gagal menyimpan ulasan aplikasi.", details: error.message },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/admin-auth";
import pool from "@/lib/db";

export async function GET(req) {
  try {
    const userData = await getSessionUser(req);

    if (!userData) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    // Cookie sesi hanya menyimpan id/username/email/role; foto profil dibaca
    // segar dari DB supaya ikut berubah setelah upload/hapus tanpa login ulang.
    const [rows] = await pool.query(
      "SELECT id_user, username, email, no_hp, foto_profile, role FROM `user` WHERE id_user = ? LIMIT 1",
      [userData.id_user]
    );
    const fresh = rows[0]
      ? {
          id_user: rows[0].id_user,
          username: rows[0].username,
          email: rows[0].email,
          no_hp: rows[0].no_hp || "",
          foto_profile: rows[0].foto_profile || null,
          role: String(rows[0].role || "user").toLowerCase(),
        }
      : userData;

    return NextResponse.json({ user: fresh }, { status: 200 });
  } catch {
    return NextResponse.json({ user: null }, { status: 500 });
  }
}

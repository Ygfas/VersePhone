import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import pool from "@/lib/db";
import { verifyAuthToken } from "@/lib/auth-token";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get("user_session")?.value;

    // Naikkan token_version supaya token yang tersebar (cookie + Bearer mobile
    // dari perangkat ini) tidak bisa dipakai lagi walau belum kedaluwarsa.
    if (raw) {
      const session = verifyAuthToken(raw);
      if (session?.id_user) {
        try {
          await pool.query(
            "UPDATE `user` SET token_version = token_version + 1 WHERE id_user = ?",
            [session.id_user]
          );
        } catch (e) {
          console.warn("[logout] gagal menaikkan token_version:", e.code || e.message);
        }
      }
    }

    cookieStore.set({
      name: "user_session",
      value: "",
      httpOnly: true,
      expires: new Date(0), // Menghapus cookie
      path: "/",
    });

    return NextResponse.json(
      { success: true, message: "Logged out successfully" },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: "Internal Server Error" },
      { status: 500 }
    );
  }
}

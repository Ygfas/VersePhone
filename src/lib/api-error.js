import { NextResponse } from "next/server";

// Bungkus handler API supaya error tak terduga (DB down, JSON rusak) dibalas
// JSON 500 yang konsisten, bukan halaman HTML error Next.
export function withErrors(handler) {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      console.error("[api] error tak tertangani:", error?.message || error);
      return NextResponse.json(
        { error: "Terjadi kesalahan pada server." },
        { status: 500 }
      );
    }
  };
}

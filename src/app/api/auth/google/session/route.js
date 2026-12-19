import { NextResponse } from "next/server";
import { takeState } from "@/lib/google-oauth-state";
import { withErrors } from "@/lib/api-error";

// Dipanggil aplikasi setelah browser Google ditutup: ambil sesi yang sudah
// dibuat oleh callback. Satu state hanya bisa dipakai sekali.
export const GET = withErrors(async (request) => {
  const state = new URL(request.url).searchParams.get("state");
  const entry = await takeState(state);

  if (!entry?.token) {
    return NextResponse.json({ message: "Sesi Google belum siap." }, { status: 404 });
  }

  return NextResponse.json(
    {
      user: entry.user,
      token: entry.token,
      role: entry.user?.role || "user",
      redirect: entry.redirect || null,
    },
    { status: 200 }
  );
});

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { sessionCookieOptions } from "@/lib/auth-token";
import { takeState } from "@/lib/google-oauth-state";

// Penukaran sesi hasil login Google (callback lewat domain yang terdaftar
// di Google) menjadi cookie user_session di origin web yang dipakai user.
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const state = searchParams.get("state") || "";
    const entry = await takeState(state);
    const returnTo =
      typeof entry?.returnTo === "string" &&
      entry.returnTo.startsWith("/") &&
      !entry.returnTo.startsWith("//")
        ? entry.returnTo
        : null;

    if (!entry?.token || !returnTo) {
      return NextResponse.redirect(new URL("/login?error=google", request.url));
    }

    const cookieStore = await cookies();
    cookieStore.set("user_session", entry.token, sessionCookieOptions());
    return NextResponse.redirect(new URL(returnTo, request.url));
  } catch (error) {
    console.error("[api] google-finish:", error?.message || error);
    return NextResponse.redirect(new URL("/login?error=google", request.url));
  }
}

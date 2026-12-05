// app/api/auth/google-web/route.js
import { NextResponse } from "next/server";
import { saveState } from "@/lib/google-oauth-state";

// Login Google lewat browser sistem (bukan WebView) supaya tidak diblokir
// Google dengan error "disallowed_useragent". Memakai implicit flow
// (response_type=id_token) karena server tidak menyimpan client secret.
const CLIENT_ID =
  process.env.GOOGLE_WEB_CLIENT_ID ||
  "56321620017-eejcdjdqm6i4ln0jlf7pc4ecmlrj8hf1.apps.googleusercontent.com";

const REDIRECT_URI =
  process.env.GOOGLE_REDIRECT_URI ||
  "https://emotion-tameness-cringe.ngrok-free.dev/api/auth/google-callback";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const state = searchParams.get("state") || crypto.randomUUID();
  const redirect = searchParams.get("redirect") || "";

  // Simpan tujuan kembali ke aplikasi; dipakai lagi setelah callback selesai.
  saveState(state, { redirect });

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "id_token",
    scope: "openid email profile",
    nonce: state,
    state,
    prompt: "select_account",
  });

  return NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
}

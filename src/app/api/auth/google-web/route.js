// app/api/auth/google-web/route.js
import { NextResponse } from "next/server";
import { saveState } from "@/lib/google-oauth-state";
import { withErrors } from "@/lib/api-error";

// Login Google lewat browser sistem (bukan WebView) supaya tidak diblokir
// Google dengan error "disallowed_useragent". Memakai implicit flow
// (response_type=id_token) karena server tidak menyimpan client secret.
const CLIENT_ID =
  process.env.GOOGLE_WEB_CLIENT_ID ||
  "56321620017-eejcdjdqm6i4ln0jlf7pc4ecmlrj8hf1.apps.googleusercontent.com";

export const GET = withErrors(async (request) => {
  const { searchParams } = new URL(request.url);
  const state = searchParams.get("state") || crypto.randomUUID();
  const redirect = searchParams.get("redirect") || "";

  // Login dari halaman web: callback tetap lewat REDIRECT_URI yang sudah
  // terdaftar di Google (ngrok), lalu ditukar ke cookie web lewat
  // /api/auth/google-finish di origin asal.
  const modeWeb = searchParams.get("mode") === "web";
  const redirectUri = process.env.GOOGLE_REDIRECT_URI ||
    "https://emotion-tameness-cringe.ngrok-free.dev/api/auth/google-callback";

  // Simpan tujuan kembali ke aplikasi; dipakai lagi setelah callback selesai.
  await saveState(state, {
    redirect,
    ...(modeWeb
      ? { webFlow: true, webOrigin: new URL(request.url).origin }
      : {}),
  });

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "id_token",
    scope: "openid email profile",
    nonce: state,
    state,
    prompt: "select_account",
  });

  return NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
});

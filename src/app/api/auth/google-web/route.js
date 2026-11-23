// app/api/auth/google-web/route.js
import { NextResponse } from "next/server";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform");

  const clientId = process.env.GOOGLE_CLIENT_ID || "56321620017-urs0kl8hr0lghilh2h6sie3o51s3pijv.apps.googleusercontent.com";
  // Agar lolos dari blokir WebView/Expo, kita buat callback mengembalikan halaman web yang otomatis postMessage token ke React Native WebView
  const host = "emotion-tameness-cringe.ngrok-free.dev";
  const protocol = "https";
  const callbackUrl = `${protocol}://${host}/api/auth/google-callback`;

  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(
    callbackUrl
  )}&response_type=code&scope=openid%20profile%20email&access_type=offline&prompt=consent`;

  return NextResponse.redirect(googleAuthUrl);
}

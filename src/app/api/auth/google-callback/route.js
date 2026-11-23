// app/api/auth/google-callback/route.js
import { NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";

const client = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID || "56321620017-urs0kl8hr0lghilh2h6sie3o51s3pijv.apps.googleusercontent.com",
  process.env.GOOGLE_CLIENT_SECRET
);

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.redirect("com.versephone.app://oauth2redirect?error=NoCodeProvided");
  }

  try {
    const host = request.headers.get("host") || "localhost:3000";
    const protocol = request.headers.get("x-forwarded-proto") || "http";
    const redirectUri = `${protocol}://${host}/api/auth/google-callback`;

    const { tokens } = await client.getToken({
      code,
      redirect_uri: redirectUri,
    });

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: client._clientId,
    });

    const payload = ticket.getPayload();
    const googleIdToken = tokens.id_token;
    const email = payload.email;

    // Tampilkan halaman HTML khusus yang mengirim token via postMessage ke React Native WebView dan menutup diri
    const htmlResponse = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Login Berhasil</title>
          <meta name="viewport" content="width=device-width, initial-scale=1">
        </head>
        <body style="font-family: sans-serif; text-align: center; padding-top: 50px; background: #f8fafc;">
          <h2 style="color: #2196F3;">Login Google Berhasil!</h2>
          <p>Mengarahkan kembali ke aplikasi...</p>
          <script>
            const token = "${googleIdToken}";
            const email = "${email}";
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: "GOOGLE_LOGIN_SUCCESS", token, email }));
            }
            // Fallback juga ke deep link scheme
            window.location.href = "com.versephone.app://oauth2redirect?token=" + encodeURIComponent(token);
          </script>
        </body>
      </html>
    `;
    return new NextResponse(htmlResponse, {
      headers: { "Content-Type": "text/html" },
    });
  } catch (error) {
    console.error("Google Callback Error:", error);
    return NextResponse.redirect(`com.versephone.app://oauth2redirect?error=${encodeURIComponent(error.message)}`);
  }
}

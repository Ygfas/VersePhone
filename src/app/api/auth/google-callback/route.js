// app/api/auth/google-callback/route.js
import { NextResponse } from "next/server";

// Google mengirim id_token di fragment URL (#id_token=...), yang tidak pernah
// sampai ke server. Halaman ini membacanya di browser, mengirim ke
// /api/auth/google untuk diverifikasi + disimpan ke DB, lalu kembali ke app.
export async function GET() {
  const html = `<!DOCTYPE html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Login Google</title>
    <style>
      body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; background: #F8FAFC; color: #0F172A; text-align: center; padding: 48px 24px; }
      h2 { color: #2196F3; }
      p { color: #475569; }
    </style>
  </head>
  <body>
    <h2 id="title">Memproses login Google...</h2>
    <p id="message">Mohon tunggu sebentar.</p>
    <script>
      (async function () {
        var title = document.getElementById("title");
        var message = document.getElementById("message");
        var params = new URLSearchParams(
          (window.location.hash || "").substring(1) || (window.location.search || "").substring(1)
        );
        var idToken = params.get("id_token");
        var state = params.get("state") || "";

        if (!idToken) {
          title.textContent = "Login gagal";
          message.textContent = params.get("error_description") || "Token Google tidak ditemukan.";
          return;
        }

        try {
          var res = await fetch("/api/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken: idToken, state: state }),
          });
          var data = await res.json();
          if (!res.ok) throw new Error(data.message || data.error || "HTTP " + res.status);

          title.textContent = "Login Google berhasil";
          message.textContent = "Kembali ke aplikasi...";
          var tujuan = data.redirect;
          if (tujuan && data.role === "admin" && tujuan === "/") tujuan = "/dashboard";
          if (tujuan) window.location.href = tujuan;
        } catch (err) {
          title.textContent = "Login gagal";
          message.textContent = err.message;
        }
      })();
    </script>
  </body>
</html>`;

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

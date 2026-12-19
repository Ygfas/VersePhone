import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureAdminTables } from "@/lib/db-init";
import { jakartaNowSql } from "@/lib/payment-sync";

export const dynamic = "force-dynamic";

// Batas aman Expo Push Service: 100 pesan per request.
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const BATCH = 100;

export async function GET(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    await ensureAdminTables().catch((e) =>
      console.warn("[push/send] init tabel dilewati:", e.message)
    );
    const [[row]] = await pool.query("SELECT COUNT(*) AS total FROM push_tokens");
    return NextResponse.json({ devices: Number(row.total) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

export async function POST(req) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    const message = String(body.body || "").trim();
    const route = String(body.route || "/notifikasi").trim();

    if (!title || title.length > 80) {
      return NextResponse.json({ error: "Judul wajib diisi, maksimal 80 karakter." }, { status: 400 });
    }
    if (!message || message.length > 220) {
      return NextResponse.json({ error: "Pesan wajib diisi, maksimal 220 karakter." }, { status: 400 });
    }
    if (!route.startsWith("/")) {
      return NextResponse.json({ error: "Tujuan notifikasi tidak valid." }, { status: 400 });
    }

    await ensureAdminTables().catch((e) =>
      console.warn("[push/send] init tabel dilewati:", e.message)
    );

    // Simpan dulu sebagai pengumuman: selalu muncul di daftar notifikasi app
    // walau push ke HP tidak terkirim (Expo Go / izin notifikasi ditolak).
    const nowSql = jakartaNowSql();
    await pool.query(
      "INSERT INTO pengumuman (title, body, route, created_at) VALUES (?, ?, ?, ?)",
      [title, message, route, nowSql]
    );

    const [rows] = await pool.query("SELECT token FROM push_tokens");
    if (rows.length === 0) {
      return NextResponse.json({
        ok: true,
        devices: 0,
        sent: 0,
        failed: 0,
        removed: 0,
        inApp: true,
        errors: ["Belum ada HP dengan izin notifikasi. Pengumuman tetap tampil di daftar notifikasi app."],
      });
    }

    // Logo toko ikut tampil di notifikasi (gambar besar). URL mengikuti domain
    // tempat request masuk — otomatis benar untuk dev (IP/ngrok) maupun produksi.
    const image = new URL("/brand/verse-logo.png", req.nextUrl.origin).toString();

    const messages = rows.map((r) => ({
      to: r.token,
      title,
      body: message,
      sound: "default",
      channelId: "pengumuman",
      priority: "high",
      richContent: { image },
      data: { route },
    }));

    let sent = 0;
    const errors = [];
    const dead = [];

    for (let i = 0; i < messages.length; i += BATCH) {
      const chunk = messages.slice(i, i + BATCH);
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(chunk),
      });
      const json = await res.json().catch(() => null);
      const tickets = json?.data;

      if (!res.ok || !Array.isArray(tickets)) {
        errors.push(json?.errors?.[0]?.message || `Expo Push HTTP ${res.status}`);
        continue;
      }

      tickets.forEach((t, idx) => {
        if (t.status === "ok") {
          sent += 1;
          return;
        }
        const code = t.details?.error || t.message || "gagal";
        errors.push(code);
        if (code === "DeviceNotRegistered") dead.push(chunk[idx].to);
      });
    }

    // Token mati (app di-uninstall / token kedaluwarsa) dibuang sekali kirim,
    // supaya kiriman berikutnya tidak menembak alamat kosong.
    if (dead.length > 0) {
      await pool.query("DELETE FROM push_tokens WHERE token IN (?)", [dead]);
    }

    return NextResponse.json({
      ok: true,
      devices: rows.length,
      sent,
      failed: rows.length - sent,
      removed: dead.length,
      errors: [...new Set(errors)].slice(0, 5),
    });
  } catch (e) {
    console.error("POST /api/push/send Error:", e.message);
    return NextResponse.json({ error: "Terjadi kesalahan pada server." }, { status: 500 });
  }
}

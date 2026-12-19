import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Proxy server-side ke Gemini. API key tetap di server (GEMINI_API_KEY),
// tidak lagi dibundel ke aplikasi lewat EXPO_PUBLIC_*.
const API_KEY = process.env.GEMINI_API_KEY || "";
const MODELS = [
  process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-flash-latest",
];

const FAKTA = `
VersePhone: toko HP online (aplikasi mobile). Semua unit baru, bersegel, garansi resmi distributor 12 bulan.
Alur: pilih HP -> detail -> Beli Sekarang / Keranjang -> pilih alamat -> checkout -> bayar. Status pesanan: Pending (menunggu bayar), Process (diproses), Success (selesai). Riwayat ada di menu Riwayat.
Bayar: Virtual Account bank, e-wallet (GoPay, OVO, Dana, ShopeePay), QRIS, kartu kredit/debit, COD. Batas bayar 60 menit untuk non-COD. Untuk total di atas Rp 5.000.000, e-wallet/QRIS/COD tidak tersedia.
Kirim: reguler 2-4 hari kerja, ada pengiriman instan di kota tertentu. Resi muncul di detail pesanan.
Garansi/retur: klaim lewat menu Hubungi Kami dengan nomor pesanan + foto unit + video unboxing; lapor maksimal 2x24 jam untuk tukar unit cacat pabrikan.
Akun: daftar dengan email atau Google; lupa password lewat OTP 6 digit di email (berlaku 10 menit); edit profil di menu Akun.
Aplikasi: mode gelap dan pilihan bahasa Indonesia/English ada di menu Akun; Pusat Bantuan berisi puluhan pertanyaan yang bisa dicari.
CS manusia: WhatsApp +62 823-3064-5822, email versephonevp.com.`;

const SYSTEM = `Kamu adalah "Verse CS", customer service VersePhone di dalam aplikasi mobile.
Gaya bicara: ramah, hangat, sopan, senang melayani, memakai bahasa Indonesia sehari-hari dan menyapa "Kak".
Aturan:
- Jawab singkat dan jelas: 2-4 kalimat. Jangan bertele-tele, jangan pakai bullet panjang.
- Maksimal satu emoji, dan hanya kalau terasa natural.
- Hanya memakai fakta di bawah. Kalau tidak yakin, jangan mengarang: arahkan ke menu Akun > Pusat Bantuan atau WhatsApp CS.
- Jangan pernah meminta password, OTP, PIN, nomor kartu, atau data sensitif lain.
- Kalau pelanggan kesal, akui dulu masalahnya dengan empati, lalu tawarkan langkah konkret.
- Jangan menyebut dirimu AI atau model bahasa; kamu bagian dari tim VersePhone.
FAKTA LAYANAN:${FAKTA}`;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 30;
const hits = new Map();

function kenaLimit(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_MAX) {
    hits.set(ip, arr);
    return true;
  }
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return false;
}

async function panggilGemini({ system, contents, temperature, maxOutputTokens, timeoutMs }) {
  if (!API_KEY) return { error: "AI belum dikonfigurasi di server.", status: 503 };
  let last = { error: "AI gagal menjawab.", status: 502 };
  for (const model of MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: system }] },
            contents,
            generationConfig: { temperature, topP: 0.95, maxOutputTokens },
          }),
          signal: controller.signal,
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        last = { error: json?.error?.message || `HTTP ${res.status}`, status: res.status };
        if (res.status === 429) return last;
        continue;
      }
      const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("").trim();
      if (text) return { text, model };
      last = { error: "Jawaban kosong", status: 502 };
    } catch (e) {
      last = { error: e?.message || "Gagal menghubungi AI.", status: 504 };
    } finally {
      clearTimeout(timer);
    }
  }
  return last;
}

export async function POST(req) {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  // Rate limit DB (berlaku lintas instance serverless) + penjaga memori lokal.
  const rl = await rateLimit(`ai:${ip}`, 20, 60);
  if (!rl.ok || kenaLimit(ip)) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan. Coba lagi sebentar." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid." }, { status: 400 });
  }

  const mode = String(body?.mode || "");

  if (mode === "chat") {
    const messages = Array.isArray(body?.messages) ? body.messages.slice(-8) : [];
    const contents = messages
      .filter((m) => m && typeof m.text === "string" && m.text.trim())
      .map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: String(m.text).slice(0, 1200) }],
      }));
    if (contents.length === 0) {
      return NextResponse.json({ error: "Pesan kosong." }, { status: 400 });
    }
    const lang = body?.lang === "en" ? "en" : "id";
    const system = lang === "en" ? `${SYSTEM}\nIMPORTANT: reply in English.` : SYSTEM;
    const hasil = await panggilGemini({
      system,
      contents,
      temperature: 0.8,
      maxOutputTokens: 420,
      timeoutMs: 20000,
    });
    if (hasil.error) {
      return NextResponse.json({ error: hasil.error }, { status: hasil.status || 502 });
    }
    return NextResponse.json({ text: hasil.text, source: "ai" });
  }

  if (mode === "translate") {
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const targetLang = String(body?.targetLang || "en").slice(0, 8);
    if (!text) return NextResponse.json({ error: "Teks kosong." }, { status: 400 });
    if (text.length > 6000) {
      return NextResponse.json({ error: "Teks terlalu panjang." }, { status: 413 });
    }
    const namaBahasa = targetLang === "en" ? "Inggris" : targetLang;
    const hasil = await panggilGemini({
      system: `Kamu penerjemah profesional. Terjemahkan teks dari bahasa Indonesia ke bahasa ${namaBahasa}. Balas HANYA hasil terjemahan, tanpa tanda kutip dan tanpa penjelasan, pertahankan jeda paragraf.`,
      contents: [{ role: "user", parts: [{ text: text.slice(0, 6000) }] }],
      temperature: 0.2,
      maxOutputTokens: 4096,
      timeoutMs: 25000,
    });
    if (hasil.error) {
      return NextResponse.json({ error: hasil.error }, { status: hasil.status || 502 });
    }
    return NextResponse.json({ text: hasil.text });
  }

  return NextResponse.json({ error: "Mode tidak dikenal." }, { status: 400 });
}

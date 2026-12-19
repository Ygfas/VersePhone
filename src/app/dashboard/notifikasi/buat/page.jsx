"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Send, Bell, Smartphone, RefreshCw, Image as ImageIcon, List } from "lucide-react";
import Image from "next/image";

const PRESETS = [
  { label: "Pengumuman", title: "Pengumuman", body: "Ada informasi baru dari VersePhone. Ketuk untuk melihat detailnya." },
  { label: "Update aplikasi", title: "Update tersedia", body: "Versi terbaru VersePhone sudah rilis. Perbarui app supaya tetap lancar." },
  { label: "Maintenance", title: "Maintenance terjadwal", body: "Layanan sedang dalam perawatan. Kami kembali normal dalam waktu dekat." },
  { label: "Promo", title: "Promo spesial hari ini", body: "Diskon menarik untuk produk pilihan. Cek sekarang sebelum kehabisan!" },
];

const TARGETS = [
  { value: "/", label: "Beranda" },
  { value: "/notifikasi", label: "Halaman Notifikasi" },
  { value: "/cart", label: "Keranjang" },
  { value: "/history", label: "Riwayat Pesanan" },
];

export default function NotifikasiPage() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [route, setRoute] = useState("/notifikasi");
  const [devices, setDevices] = useState(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const loadDevices = async () => {
    try {
      const res = await fetch("/api/push/send");
      const data = await res.json();
      if (res.ok) setDevices(data.devices);
      else setDevices(-1);
    } catch (_) {
      setDevices(-1);
    }
  };

  useEffect(() => {
    fetch("/api/push/send")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setDevices(d ? d.devices : -1))
      .catch(() => setDevices(-1));
  }, []);

  const handleSend = async () => {
    setError("");
    setResult(null);
    if (!title.trim() || !body.trim()) {
      setError("Judul dan pesan wajib diisi.");
      return;
    }
    if (!confirm(`Kirim notifikasi ke ${Math.max(0, devices ?? 0)} HP sekarang?`)) return;

    setSending(true);
    try {
      const res = await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, route }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Gagal mengirim notifikasi.");
      else {
        setResult(data);
        setDevices(data.devices - data.removed);
      }
    } catch (e) {
      setError(e.message);
    }
    setSending(false);
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Buat Notifikasi</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Kirim pemberitahuan yang muncul di layar pengguna walau app sedang ditutup, dan tersimpan di daftar Notifikasi.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Link
            href="/dashboard/notifikasi"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
          >
            <List size={12} /> Daftar notifikasi
          </Link>
          <button
            onClick={loadDevices}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50"
          >
            <RefreshCw size={12} />{" "}
            {devices === null
              ? "Memuat..."
              : devices < 0
              ? "Gagal memuat"
              : `${devices} HP terdaftar`}
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* Form */}
        <div className="bg-white rounded-xl border border-gray-100 p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => { setTitle(p.title); setBody(p.body); }}
                className="px-3 py-1.5 text-xs rounded-full border border-gray-200 text-gray-600 hover:bg-gray-900 hover:text-white hover:border-gray-900 transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500">Judul</label>
            <input
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Maintenance malam ini"
              className="w-full mt-1 px-3 py-2.5 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400"
            />
            <div className="text-right text-[10px] text-gray-300 mt-0.5">{title.length}/80</div>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500">Pesan</label>
            <textarea
              value={body}
              maxLength={220}
              rows={4}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Tulis pemberitahuan singkat..."
              className="w-full mt-1 px-3 py-2.5 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400 resize-none"
            />
            <div className="text-right text-[10px] text-gray-300 mt-0.5">{body.length}/220</div>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-500">Dibuka ke halaman</label>
            <select
              value={route}
              onChange={(e) => setRoute(e.target.value)}
              className="w-full mt-1 px-3 py-2.5 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400 bg-white"
            >
              {TARGETS.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-gray-400">
            <ImageIcon size={12} /> Logo toko otomatis ikut tampil di notifikasi.
          </div>

          <button
            onClick={handleSend}
            disabled={sending}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800 disabled:opacity-50"
          >
            <Send size={14} /> {sending ? "Mengirim..." : "Kirim ke semua HP"}
          </button>

          {error && <div className="text-xs text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</div>}

          {result && (
            <div className="text-xs rounded-lg px-3 py-2 bg-green-50 text-green-700 space-y-0.5">
              <div className="font-medium">
                {result.devices > 0
                  ? `Terkirim ke ${result.sent} dari ${result.devices} HP.`
                  : "Pengumuman tersimpan."}
              </div>
              {result.devices === 0 && (
                <div className="text-gray-500">
                  Belum ada HP dengan izin notifikasi — pengumuman tetap tampil di daftar notifikasi app.
                </div>
              )}
              {result.devices > 0 && result.failed > 0 && (
                <div className="text-amber-600">{result.failed} gagal terkirim.</div>
              )}
              {result.removed > 0 && <div className="text-gray-500">{result.removed} token mati dibersihkan.</div>}
              {result.errors?.length > 0 && <div className="text-gray-500">Info: {result.errors.join(", ")}</div>}
            </div>
          )}
        </div>

        {/* Pratinjau */}
        <div className="bg-white rounded-xl border border-gray-100 p-5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-gray-500 mb-4">
            <Smartphone size={13} /> Pratinjau di HP
          </div>
          <div className="rounded-2xl bg-gray-900 p-3">
            <div className="flex items-start gap-2.5 bg-white/95 rounded-xl px-3 py-2.5 shadow">
              <Image width={0} height={0} sizes="100vw" unoptimized src="/brand/verse-logo.png" alt="VersePhone" className="w-9 h-9 rounded-lg object-contain bg-white flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-[10px] text-gray-400">
                  <span className="font-medium text-gray-500">versephone</span>
                  <span>sekarang</span>
                </div>
                <div className="text-[13px] font-semibold text-gray-900 line-clamp-1">
                  {title || "Judul notifikasi"}
                </div>
                <div className="text-[12px] text-gray-600 line-clamp-2">
                  {body || "Isi pesan akan muncul di sini saat admin mengirim notifikasi."}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 text-[11px] text-gray-400 space-y-1">
            <div className="flex items-center gap-1.5"><Bell size={11} /> Muncul sebagai banner di layar walau app ditutup.</div>
            <div>HP harus punya app versi APK yang sudah diizinkan mengirim notifikasi.</div>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function LupaPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [ulangi, setUlangi] = useState("");
  const [pesan, setPesan] = useState("");
  const [devOtp, setDevOtp] = useState("");
  const [loading, setLoading] = useState(false);

  const kirimKode = async (e) => {
    e.preventDefault();
    setPesan("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Gagal mengirim kode (${res.status})`);
      setDevOtp(data.devOtp || "");
      setPesan(data.message || "Kode OTP sudah dikirim ke email.");
      setStep(2);
    } catch (err) {
      setPesan(err.message);
    } finally {
      setLoading(false);
    }
  };

  const simpanPassword = async (e) => {
    e.preventDefault();
    setPesan("");
    if (password !== ulangi) return setPesan("Konfirmasi password tidak sama.");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, otp, newPassword: password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Gagal menyimpan password (${res.status})`);
      setPesan("Password berhasil diganti. Mengalihkan ke halaman login…");
      setTimeout(() => router.push("/login"), 1200);
    } catch (err) {
      setPesan(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-[380px] rounded-xl border bg-card p-6 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Lupa Password</h1>
        <p className="text-sm text-muted-foreground mt-1 mb-6">
          {step === 1
            ? "Masukkan email terdaftar, kami kirim kode 6 digit (berlaku 10 menit)."
            : "Masukkan kode dari email dan password baru."}
        </p>

        {step === 1 ? (
          <form onSubmit={kirimKode} className="space-y-4">
            <div>
              <label htmlFor="email" className="text-sm font-medium">Email</label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Mengirim…" : "Kirim Kode"}
            </Button>
          </form>
        ) : (
          <form onSubmit={simpanPassword} className="space-y-4">
            <div>
              <label htmlFor="otp" className="text-sm font-medium">Kode OTP</label>
              <input
                id="otp"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6 digit"
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm tracking-[0.4em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div>
              <label htmlFor="password" className="text-sm font-medium">Password Baru</label>
              <input
                id="password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="min. 8 karakter + angka"
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div>
              <label htmlFor="ulangi" className="text-sm font-medium">Ulangi Password</label>
              <input
                id="ulangi"
                type="password"
                required
                minLength={8}
                value={ulangi}
                onChange={(e) => setUlangi(e.target.value)}
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Menyimpan…" : "Simpan Password Baru"}
            </Button>
            <button type="button" onClick={() => setStep(1)} className="w-full text-xs text-muted-foreground underline">
              Ganti email / kirim ulang kode
            </button>
          </form>
        )}

        {devOtp && (
          <p className="mt-4 text-xs font-semibold text-amber-600">
            Mode development: SMTP belum aktif, kode Anda {devOtp}
          </p>
        )}
        {pesan && <p className="mt-4 text-xs font-semibold text-muted-foreground">{pesan}</p>}

        <p className="mt-6 text-center text-sm">
          Ingat password? <Link href="/login" className="text-blue-600 underline">Masuk</Link>
        </p>
      </div>
    </div>
  );
}

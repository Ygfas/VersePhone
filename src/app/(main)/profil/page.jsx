"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export default function ProfilPage() {
  const [form, setForm] = useState({ username: "", email: "", no_hp: "" });
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          setForm({ username: d.user.username || "", email: d.user.email || "", no_hp: d.user.no_hp || "" });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setStatus("Menyimpan…");
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: form.username, no_hp: form.no_hp }),
    });
    const data = await res.json().catch(() => ({}));
    setStatus(res.ok ? "Profil tersimpan." : data.error || "Gagal menyimpan.");
  };

  if (loading) return <div className="p-10 text-center text-sm text-muted-foreground">Memuat profil…</div>;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <h1 className="text-3xl font-black tracking-tighter mb-8">Profil Saya</h1>

      <form onSubmit={submit} className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10 max-w-xl space-y-4">
        <div>
          <label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Username</label>
          <input
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Email</label>
          <input value={form.email} readOnly className="mt-1 w-full rounded-xl border border-input bg-muted px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">No HP</label>
          <input
            value={form.no_hp}
            onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
            className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
        </div>

        <div className="flex items-center gap-4">
          <button type="submit" className="px-6 py-3 rounded-xl bg-primary text-primary-foreground font-bold">
            Simpan
          </button>
          <Link href="/alamat" className="text-sm font-semibold text-blue-600">Kelola alamat</Link>
          <Link href="/riwayat" className="text-sm font-semibold text-blue-600">Riwayat pesanan</Link>
        </div>

        {status && <p className="text-xs font-semibold text-muted-foreground">{status}</p>}
      </form>
    </div>
  );
}

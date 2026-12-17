"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";

export default function ProfilPage() {
  const [form, setForm] = useState({ username: "", email: "", no_hp: "" });
  const [foto, setFoto] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          setForm({ username: d.user.username || "", email: d.user.email || "", no_hp: d.user.no_hp || "" });
          setFoto(d.user.foto_profile || null);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const uploadFoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setStatus("Mengunggah foto…");
    const fd = new FormData();
    fd.append("foto", file);
    const res = await fetch("/api/profile/photo", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setFoto(data.user?.foto_profile || null);
      setStatus("Foto profil diperbarui.");
    } else {
      setStatus(data.error || "Gagal mengunggah foto.");
    }
    setUploading(false);
  };

  const hapusFoto = async () => {
    setUploading(true);
    const res = await fetch("/api/profile/photo", { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setFoto(null);
      setStatus("Foto profil dihapus.");
    } else {
      setStatus(data.error || "Gagal menghapus foto.");
    }
    setUploading(false);
  };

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
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-full overflow-hidden bg-muted flex items-center justify-center shrink-0 border border-slate-200 dark:border-white/10">
            {foto ? (
              <Image src={foto} alt="Foto profil" width={80} height={80} className="object-cover w-full h-full" />
            ) : (
              <span className="text-2xl font-black text-muted-foreground">{(form.username || "?").slice(0, 1).toUpperCase()}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="px-4 py-2 rounded-xl border border-input text-sm font-bold cursor-pointer hover:bg-muted">
              {uploading ? "Memproses…" : foto ? "Ganti foto" : "Unggah foto"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={uploadFoto} disabled={uploading} />
            </label>
            {foto && (
              <button type="button" onClick={hapusFoto} disabled={uploading} className="text-sm font-semibold text-red-600">
                Hapus foto
              </button>
            )}
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">JPG/PNG/WEBP maksimal 2 MB.</p>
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

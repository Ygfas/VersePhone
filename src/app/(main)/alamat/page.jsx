"use client";
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

const KOSONG = {
  label_alamat: "Rumah",
  nama_penerima: "",
  no_hp_penerima: "",
  alamat_lengkap: "",
  kota_kecamatan: "",
  kode_pos: "",
};

export default function AlamatPage() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(KOSONG);
  const [loading, setLoading] = useState(true);
  const [pesan, setPesan] = useState("");

  const load = () =>
    fetch("/api/alamat")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch(() => {});

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, []);

  const tambah = async (e) => {
    e.preventDefault();
    setPesan("");
    const res = await fetch("/api/alamat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setPesan(data.error || "Gagal menyimpan alamat.");
    setForm(KOSONG);
    setPesan("Alamat ditambahkan.");
    await load();
  };

  const jadikanUtama = async (id) => {
    await fetch(`/api/alamat/${id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ is_primary: true }),
    });
    await load();
  };

  const hapus = async (id) => {
    if (!window.confirm("Hapus alamat ini?")) return;
    await fetch(`/api/alamat/${id}`, { method: "DELETE" });
    await load();
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <h1 className="text-3xl font-black tracking-tighter mb-8">Alamat Pengiriman</h1>

      <div className="grid lg:grid-cols-[1.2fr_1fr] gap-8">
        <div className="space-y-4">
          {loading && <p className="text-sm text-muted-foreground">Memuat alamat…</p>}
          {!loading && rows.length === 0 && (
            <p className="text-sm text-muted-foreground">Belum ada alamat. Tambahkan di form sebelah.</p>
          )}

          {rows.map((a) => (
            <div key={a.id_alamat} className="bg-white dark:bg-neutral-900 rounded-[24px] p-5 border border-slate-200/70 dark:border-white/10">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-bold">
                    {a.label_alamat}
                    {Number(a.is_primary) === 1 && (
                      <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">Utama</span>
                    )}
                  </p>
                  <p className="text-sm mt-1">{a.nama_penerima} · {a.no_hp_penerima}</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {[a.alamat_lengkap, a.kota_kecamatan, a.kode_pos].filter(Boolean).join(", ")}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  {Number(a.is_primary) !== 1 && (
                    <button onClick={() => jadikanUtama(a.id_alamat)} className="text-xs font-semibold text-blue-600">
                      Jadikan utama
                    </button>
                  )}
                  <button onClick={() => hapus(a.id_alamat)} className="text-neutral-400 hover:text-red-500">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={tambah} className="bg-white dark:bg-neutral-900 rounded-[24px] p-6 border border-slate-200/70 dark:border-white/10 h-fit space-y-3">
          <h2 className="font-bold">Tambah Alamat</h2>
          <input
            placeholder="Label (Rumah/Kantor)"
            value={form.label_alamat}
            onChange={(e) => setForm({ ...form, label_alamat: e.target.value })}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Nama penerima"
            value={form.nama_penerima}
            onChange={(e) => setForm({ ...form, nama_penerima: e.target.value })}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="No HP penerima"
            value={form.no_hp_penerima}
            onChange={(e) => setForm({ ...form, no_hp_penerima: e.target.value })}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
          <textarea
            required
            placeholder="Alamat lengkap"
            value={form.alamat_lengkap}
            onChange={(e) => setForm({ ...form, alamat_lengkap: e.target.value })}
            className="w-full min-h-24 rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
          <input
            placeholder="Kota / kecamatan"
            value={form.kota_kecamatan}
            onChange={(e) => setForm({ ...form, kota_kecamatan: e.target.value })}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
          <input
            placeholder="Kode pos"
            value={form.kode_pos}
            onChange={(e) => setForm({ ...form, kode_pos: e.target.value })}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
          />
          <button type="submit" className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-bold">
            Simpan Alamat
          </button>
          {pesan && <p className="text-xs font-semibold text-muted-foreground">{pesan}</p>}
        </form>
      </div>
    </div>
  );
}

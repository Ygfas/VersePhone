"use client";
import { useEffect, useState, useCallback } from "react";
import { Search, Eye, X, Trash2, RefreshCw } from "lucide-react";
import Image from "next/image";

const STATUS_COLORS = {
  Pending: "bg-yellow-50 text-yellow-700 border-yellow-200",
  Process: "bg-blue-50 text-blue-700 border-blue-200",
  Shipped: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Delivered: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Success: "bg-green-50 text-green-700 border-green-200",
  Cancelled: "bg-red-50 text-red-700 border-red-200",
};

// Label metode bayar — nilainya id dari checkout (api/payment).
const METODE_LABELS = {
  all: "Midtrans",
  qris: "QRIS",
  gopay: "GoPay",
  bca: "BCA",
  mandiri: "Mandiri",
  bri: "BRI",
  credit_card: "Kartu",
  kredivo: "Kredivo",
  akulaku: "Akulaku",
  cod: "COD",
  manual: "Manual",
};
const metodeLabel = (m) => METODE_LABELS[String(m || "").toLowerCase()] || "Tidak tercatat";
const isCod = (m) => String(m || "").toLowerCase() === "cod";

export default function InvoicePage() {
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [editStatus, setEditStatus] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [resi, setResi] = useState("");
  const [savingResi, setSavingResi] = useState(false);

  const load = useCallback(async (q = "") => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard/invoice?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      
      if (Array.isArray(data)) {
        setRows(data);
      } else {
        console.error("API Error:", data);
        setRows([]); 
      }
    } catch (error) {
      console.error("Fetch failed:", error);
      setRows([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = (e) => {
    e.preventDefault();
    load(query);
  };

  const handleDelete = async (id) => {
    if (!confirm("Hapus transaksi ini?")) return;
    setDeleting(id);
    await fetch(`/api/dashboard/invoice/${id}`, { method: "DELETE" });
    setDeleting(null);
    load(query);
  };

  const handleStatusUpdate = async () => {
    if (!editStatus?.status) return;
    const res = await fetch(`/api/dashboard/invoice/${editStatus.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: editStatus.status }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Gagal mengubah status.");
      return;
    }
    setEditStatus(null);
    load(query);
  };

  const openDetail = async (row) => {
    setSelected({ ...row, resi: row.resi ?? null, voucher: null });
    setResi(row.resi || "");
    setDetailLoading(true);
    try {
      const detail = await fetch(`/api/dashboard/invoice/${row.id_transaksi}`).then((r) => r.json());
      setSelected((prev) =>
        prev && prev.id_transaksi === row.id_transaksi
          ? { ...prev, resi: detail.resi ?? null, voucher: detail.voucher ?? null }
          : prev
      );
      setResi(detail.resi || "");
    } catch (_) {
      // tetap tampilkan data list bila detail gagal dimuat
    }
    setDetailLoading(false);
  };

  const saveResi = async () => {
    if (!selected) return;
    setSavingResi(true);
    try {
      const res = await fetch(`/api/dashboard/invoice/${selected.id_transaksi}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resi: resi.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan nomor resi.");
      setSelected((prev) => (prev ? { ...prev, resi: data.resi ?? null } : prev));
      setResi(data.resi || "");
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
    setSavingResi(false);
  };

  // Status yang boleh dipilih diambil dari server (allowedTransitions), bukan
  // daftar mati — supaya Pending -> Process untuk COD benar-benar tersedia.
  const openStatusEditor = async (row) => {
    setEditStatus({ id: row.id_transaksi, status: "", options: [], loading: true });
    try {
      const detail = await fetch(`/api/dashboard/invoice/${row.id_transaksi}`).then((r) => r.json());
      const options = Array.isArray(detail.allowedTransitions) ? detail.allowedTransitions : [];
      setEditStatus({ id: row.id_transaksi, status: options[0] || "", options, loading: false });
    } catch (_) {
      setEditStatus({ id: row.id_transaksi, status: "", options: [], loading: false });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Invoice & Transaksi</h2>
          <p className="text-xs text-gray-400 mt-0.5">{rows.length} transaksi ditemukan</p>
        </div>
        <button onClick={() => load(query)} className="p-2 rounded-lg hover:bg-gray-50 text-gray-400">
          <RefreshCw size={16} />
        </button>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kode transaksi, nama produk..."
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg outline-none focus:border-gray-400 bg-white"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2.5 bg-gray-900 text-white text-sm rounded-lg hover:bg-gray-800 transition-colors"
        >
          Cari
        </button>
      </form>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                {["Kode", "Produk", "Pembeli", "Alamat", "Kontak", "Status", "Metode", "Waktu", "Aksi"].map(
                  (h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-medium text-gray-500">
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-xs text-gray-400">
                    Memuat data...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-xs text-gray-400">
                    Tidak ada transaksi ditemukan
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id_transaksi} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-gray-700">{r.kode_transaksi}</td>
                    <td className="px-4 py-3 text-xs text-gray-700">{r.nama_produk}</td>
                    <td className="px-4 py-3 text-xs text-gray-700">
                      {r.first_name} {r.user_name}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 max-w-[120px] truncate">
                      {r.alamat}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">{r.no_tlp_or_email}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border font-medium ${
                          STATUS_COLORS[r.status] || "bg-gray-50 text-gray-600 border-gray-200"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border font-medium ${
                          isCod(r.metode)
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-gray-50 text-gray-600 border-gray-200"
                        }`}
                      >
                        {metodeLabel(r.metode)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                      {r.waktu_pembayaran ? new Date(r.waktu_pembayaran).toLocaleDateString("id-ID") : "-"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => openDetail(r)}
                          className="p-1.5 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                          title="Detail"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          onClick={() => openStatusEditor(r)}
                          className="px-2 py-1 rounded-md text-xs text-gray-500 hover:bg-gray-100 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(r.id_transaksi)}
                          disabled={deleting === r.id_transaksi}
                          className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                          title="Hapus"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900 text-sm">Detail Transaksi</h3>
              <button onClick={() => setSelected(null)}>
                <X size={16} className="text-gray-400" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-3">
              {[
                ["Kode Transaksi", selected.kode_transaksi],
                ["Produk", selected.nama_produk],
                ["Jumlah", `${selected.qty || 1} unit`],
                ["Pembeli", `${selected.first_name} ${selected.user_name}`],
                ["Alamat", selected.alamat],
                ["Kontak", selected.no_tlp_or_email],
                ["Status", selected.status],
                ["Pembayaran", metodeLabel(selected.metode)],
                ["Waktu Pembayaran", selected.waktu_pembayaran],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span className="text-xs text-gray-400">{k}</span>
                  <span className="text-xs font-medium text-gray-800 text-right max-w-[200px] truncate">
                    {v ?? "-"}
                  </span>
                </div>
              ))}
              {selected.voucher ? (
                <div className="flex justify-between">
                  <span className="text-xs text-gray-400">Voucher</span>
                  <span className="text-xs font-medium text-gray-800 text-right max-w-[200px] truncate">
                    {selected.voucher.kode} · -
                    {Number(selected.voucher.diskon || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ) : null}

              <div className="pt-2 border-t border-gray-50">
                <label className="text-xs text-gray-400 mb-1 block">Nomor Resi</label>
                <div className="flex gap-2">
                  <input
                    value={resi}
                    onChange={(e) => setResi(e.target.value)}
                    placeholder="Belum ada resi"
                    maxLength={60}
                    className="flex-1 min-w-0 border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-gray-400"
                  />
                  <button
                    onClick={saveResi}
                    disabled={savingResi || detailLoading}
                    className="px-3 py-2 bg-gray-900 text-white rounded-lg text-xs hover:bg-gray-800 disabled:opacity-50"
                  >
                    {savingResi ? "..." : "Simpan"}
                  </button>
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  {detailLoading
                    ? "Memuat detail..."
                    : selected.resi
                      ? `Tersimpan: ${selected.resi}`
                      : "Resi belum diisi"}
                </p>
              </div>

              {isCod(selected.metode) && selected.status === "Pending" ? (
                <p className="text-xs leading-relaxed text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  COD belum dibayar. Ubah ke <b>Process</b> saat barang disiapkan/diantar — tidak ada
                  batas waktu bayar, uang ditagih tunai saat diterima.
                </p>
              ) : null}
              {selected.bukti_pembayaran && (
                <div>
                  <p className="text-xs text-gray-400 mb-2">Bukti Pembayaran</p>
                  <Image width={0} height={0} sizes="100vw" unoptimized
                    src={`data:image/jpeg;base64,${selected.bukti_pembayaran}`}
                    alt="bukti"
                    className="w-full rounded-lg border border-gray-100 object-cover max-h-48"
                    onError={(e) => (e.target.style.display = "none")}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Status Modal */}
      {editStatus && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900 text-sm">Update Status</h3>
              <button onClick={() => setEditStatus(null)}>
                <X size={16} className="text-gray-400" />
              </button>
            </div>
            <div className="px-6 py-4">
              {editStatus.loading ? (
                <p className="text-xs text-gray-400">Memuat status yang tersedia...</p>
              ) : editStatus.options.length === 0 ? (
                <p className="text-xs text-gray-500">
                  Tidak ada perubahan status yang tersedia untuk transaksi ini.
                </p>
              ) : (
                <>
                  <label className="text-xs text-gray-400">Status baru</label>
                  <select
                    value={editStatus.status}
                    onChange={(e) => setEditStatus({ ...editStatus, status: e.target.value })}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-gray-400 mt-1"
                  >
                    {editStatus.options.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <div className="flex gap-2 mt-4">
                <button
                  onClick={() => setEditStatus(null)}
                  className="flex-1 py-2.5 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  onClick={handleStatusUpdate}
                  disabled={editStatus.loading || !editStatus.status}
                  className="flex-1 py-2.5 bg-gray-900 text-white rounded-lg text-sm hover:bg-gray-800 disabled:opacity-40"
                >
                  Simpan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
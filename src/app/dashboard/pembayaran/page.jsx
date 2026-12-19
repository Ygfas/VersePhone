"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X, RefreshCw, ImageOff, Loader2 } from "lucide-react";
import Image from "next/image";

function formatWaktu(value) {
  if (!value) return "-";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(`${String(value).replace(" ", "T")}+07:00`));
  } catch {
    return String(value);
  }
}

export default function PaymentReviewPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/payment-review", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.message);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (orderId, action) => {
    setBusy(orderId);
    try {
      const res = await fetch("/api/dashboard/payment-review", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setItems((prev) => prev.filter((row) => row.order_id !== orderId));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Review Bukti Pembayaran</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {loading ? "Memuat..." : `${items.length} bukti menunggu verifikasi`}
          </p>
        </div>
        <button
          onClick={load}
          className="p-2 rounded-lg hover:bg-gray-50 text-gray-400"
          title="Muat ulang"
        >
          <RefreshCw size={16} />
        </button>
      </div>

      {error && (
        <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-gray-100 rounded-xl py-16 flex items-center justify-center gap-2 text-xs text-gray-400">
          <Loader2 size={14} className="animate-spin" /> Memuat bukti pembayaran...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-gray-100 rounded-xl py-16 flex flex-col items-center gap-2 text-xs text-gray-400">
          <ImageOff size={20} />
          Tidak ada bukti pembayaran yang menunggu review.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.order_id}
              className="bg-white border border-gray-100 rounded-xl overflow-hidden flex flex-col"
            >
              <a href={item.bukti} target="_blank" rel="noreferrer" className="block bg-gray-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <Image width={0} height={0} sizes="100vw" unoptimized
                  src={item.bukti}
                  alt={`Bukti ${item.order_id}`}
                  className="w-full h-52 object-contain"
                />
              </a>

              <div className="p-4 space-y-2 flex-1">
                <p className="font-mono text-xs text-gray-700 break-all">{item.order_id}</p>
                <p className="text-xs text-gray-600">
                  {item.pembeli} · {item.kontak}
                </p>
                <p className="text-xs text-gray-400">{item.nama_produk || "-"}</p>
                <p className="text-[11px] text-gray-400">{formatWaktu(item.waktu)}</p>
                <span className="inline-block text-[11px] px-2 py-0.5 rounded-full border border-yellow-200 bg-yellow-50 text-yellow-700">
                  {item.status} · menunggu review
                </span>
              </div>

              <div className="flex gap-2 px-4 pb-4">
                <button
                  onClick={() => decide(item.order_id, "approve")}
                  disabled={busy === item.order_id}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-gray-900 text-white text-xs font-medium hover:bg-gray-800 disabled:opacity-60"
                >
                  <Check size={14} /> Setujui (Proses)
                </button>
                <button
                  onClick={() => decide(item.order_id, "reject")}
                  disabled={busy === item.order_id}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 disabled:opacity-60"
                >
                  <X size={14} /> Tolak
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export default function NotifikasiPage() {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = () =>
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : { items: [], unreadCount: 0 }))
      .then((d) => {
        setItems(Array.isArray(d.items) ? d.items : []);
        setUnread(Number(d.unreadCount) || 0);
      })
      .catch(() => {});

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, []);

  const tandaiSemua = async () => {
    const keys = items.filter((n) => !n.isRead).map((n) => n.key);
    if (!keys.length) return;
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnread(0);
    await fetch("/api/notifications/read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ keys }),
    });
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-neutral-950 px-4 py-10 sm:px-10 lg:px-20">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-3xl font-black tracking-tighter">
          Notifikasi
          {unread > 0 && (
            <span className="ml-3 text-xs font-bold px-2 py-1 rounded-full bg-blue-100 text-blue-700 align-middle">
              {unread} baru
            </span>
          )}
        </h1>
        {unread > 0 && (
          <button onClick={tandaiSemua} className="text-sm font-semibold text-blue-600">
            Tandai semua dibaca
          </button>
        )}
      </div>

      {loading && <p className="text-sm text-muted-foreground">Memuat notifikasi…</p>}
      {!loading && items.length === 0 && (
        <div className="bg-white dark:bg-neutral-900 rounded-[24px] p-10 text-center border border-slate-200/70 dark:border-white/10">
          <p className="text-muted-foreground">Belum ada notifikasi.</p>
        </div>
      )}

      <div className="space-y-3">
        {items.map((n) => (
          <div
            key={n.key}
            className={`rounded-[20px] p-5 border flex flex-col sm:flex-row sm:items-center gap-3 ${
              n.isRead
                ? "bg-white dark:bg-neutral-900 border-slate-200/70 dark:border-white/10"
                : "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900"
            }`}
          >
            <div className="flex-1 min-w-0">
              <p className="font-bold">{n.title}</p>
              <p className="text-sm text-muted-foreground">{n.body}</p>
              {n.detail && <p className="text-xs text-muted-foreground mt-1">{n.detail}</p>}
            </div>
            {n.orderCode && (
              <Link href="/riwayat" className="text-xs font-semibold text-blue-600 shrink-0">
                Lihat pesanan
              </Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

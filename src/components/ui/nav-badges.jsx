"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingCart, Bell } from "lucide-react";
import { useCart } from "@/lib/cart-store";

// Dua ikon kecil di navbar: jumlah item keranjang dan notifikasi belum dibaca.
// Angka keranjang dari store (DB bila login, localStorage bila tamu).
export default function NavBadges({ user, className = "" }) {
  const cart = useCart();
  const [unread, setUnread] = useState(0);

  const cartCount = cart.reduce((n, item) => n + (Number(item.qty) || 0), 0);

  // Tanpa user tidak ada notifikasi; nilainya diturunkan saat render supaya
  // tidak perlu setState sinkron di dalam effect.
  const shownUnread = user ? unread : 0;

  useEffect(() => {
    if (!user) return;
    let alive = true;
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d) setUnread(Number(d.unreadCount) || 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user]);

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <Link
        href="/cart"
        aria-label={`Keranjang, ${cartCount} item`}
        className="relative p-2.5 rounded-full bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors"
      >
        <ShoppingCart size={18} />
        {cartCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-4 text-center">
            {cartCount > 99 ? "99+" : cartCount}
          </span>
        )}
      </Link>

      <Link
        href="/notifikasi"
        aria-label={shownUnread > 0 ? `Notifikasi, ${shownUnread} belum dibaca` : "Notifikasi"}
        className="relative p-2.5 rounded-full bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors"
      >
        <Bell size={18} />
        {shownUnread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-4 text-center">
            {shownUnread > 99 ? "99+" : shownUnread}
          </span>
        )}
      </Link>
    </div>
  );
}

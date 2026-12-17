"use client";
import { useEffect } from "react";
import { hydrate } from "@/lib/cart-store";

// Menyiapkan isi keranjang sekali per halaman: dari DB bila login,
// dari localStorage bila tamu.
export default function CartHydrator({ user }) {
  useEffect(() => {
    hydrate(user);
  }, [user?.id_user]);
  return null;
}

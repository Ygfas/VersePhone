"use client";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// true hanya di client setelah hydration; false saat render di server.
// Dipakai sebagai pengganti pola `useEffect(() => setMounted(true), [])`
// yang sekarang ditandai error oleh react-hooks/set-state-in-effect.
export function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

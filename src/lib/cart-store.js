"use client";
import { useSyncExternalStore } from "react";

// Satu store keranjang untuk web. Mode ditentukan saat hydrate:
// - login   -> server (tabel cart_item, lintas device)
// - tamu    -> localStorage (key sama dengan pola mobile: verse_cart_guest)
// ponytail: dua sumber data; kalau nanti keranjang tamu perlu lintas device,
// pindahkan guest ke cookie anonim + DB juga.
const GUEST_KEY = "verse_cart_guest";
const EMPTY = [];

let items = EMPTY;
let serverMode = false;
let hydrated = false;
const listeners = new Set();

function emit() {
  listeners.forEach((l) => l());
}

function setItems(next) {
  items = next;
  emit();
}

function readGuest() {
  try {
    return JSON.parse(localStorage.getItem(GUEST_KEY) || "[]");
  } catch {
    return EMPTY;
  }
}

function writeGuest(next) {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify(next));
  } catch {
    /* storage penuh / mode privat: abaikan */
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot() {
  return items;
}

export function useCart() {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

async function fetchCart() {
  const res = await fetch("/api/cart").catch(() => null);
  if (!res?.ok) return null;
  const data = await res.json();
  return Array.isArray(data) ? data : null;
}

export async function refresh() {
  if (!serverMode) return;
  const data = await fetchCart();
  if (data) setItems(data);
}

export async function hydrate(user) {
  if (hydrated) return;
  hydrated = true;
  serverMode = Boolean(user?.id_user);

  if (!serverMode) {
    setItems(readGuest());
    return;
  }

  // Pindahkan isi keranjang tamu ke DB sekali, lalu kosongkan yang lokal.
  const guest = readGuest();
  if (guest.length) {
    await fetch("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        items: guest.map((g) => ({ id_detail_produk: g.id_detail_produk, qty: g.qty })),
      }),
    }).catch(() => {});
    writeGuest(EMPTY);
  }

  await refresh();
}

export async function addItem(item, qty = 1) {
  if (serverMode) {
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [{ id_detail_produk: item.id_detail_produk, qty }] }),
    }).catch(() => null);
    if (res?.ok) setItems(await res.json());
    return;
  }

  const next = [...items];
  const i = next.findIndex((x) => x.id_detail_produk === item.id_detail_produk);
  if (i >= 0) next[i] = { ...next[i], qty: next[i].qty + qty };
  else next.push({ ...item, qty });
  setItems(next);
  writeGuest(next);
}

export async function updateQty(idDetail, qty) {
  if (serverMode) {
    if (qty <= 0) return removeItem(idDetail);
    setItems(items.map((x) => (x.id_detail_produk === idDetail ? { ...x, qty } : x)));
    await fetch("/api/cart", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id_detail_produk: idDetail, qty }),
    }).catch(() => {});
    return;
  }

  const next =
    qty <= 0
      ? items.filter((x) => x.id_detail_produk !== idDetail)
      : items.map((x) => (x.id_detail_produk === idDetail ? { ...x, qty } : x));
  setItems(next);
  writeGuest(next);
}

export async function removeItem(idDetail) {
  if (serverMode) {
    setItems(items.filter((x) => x.id_detail_produk !== idDetail));
    await fetch(`/api/cart?id_detail_produk=${idDetail}`, { method: "DELETE" }).catch(() => {});
    return;
  }
  const next = items.filter((x) => x.id_detail_produk !== idDetail);
  setItems(next);
  writeGuest(next);
}

export async function clearCart() {
  if (serverMode) {
    setItems(EMPTY);
    await fetch("/api/cart?all=1", { method: "DELETE" }).catch(() => {});
    return;
  }
  setItems(EMPTY);
  writeGuest(EMPTY);
}

export function isServerMode() {
  return serverMode;
}

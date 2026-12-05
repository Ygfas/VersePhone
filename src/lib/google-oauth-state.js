// Penyimpanan sementara hasil OAuth Google (state -> sesi).
// Dipakai bersama oleh /api/auth/google-web, /api/auth/google, dan
// /api/auth/google/session. Disimpan di globalThis supaya tetap sama walau
// tiap route Next.js punya bundle sendiri saat dev.
const STORE_KEY = "__verseGoogleOAuthStates";
const TTL_MS = 10 * 60 * 1000;

function store() {
  if (!globalThis[STORE_KEY]) globalThis[STORE_KEY] = new Map();
  return globalThis[STORE_KEY];
}

export function saveState(state, data) {
  if (!state) return;
  const map = store();
  const now = Date.now();
  for (const [key, value] of map) {
    if (value.exp < now) map.delete(key);
  }
  // Gabung dengan data sebelumnya (redirect disimpan saat google-web,
  // token disimpan saat callback) tanpa menghapus isian lain.
  map.set(state, { ...(map.get(state) || {}), ...data, exp: now + TTL_MS });
}

export function peekState(state) {
  if (!state) return null;
  const entry = store().get(state);
  if (!entry || entry.exp < Date.now()) return null;
  return entry;
}

export function takeState(state) {
  if (!state) return null;
  const map = store();
  const entry = map.get(state);
  map.delete(state);
  if (!entry || entry.exp < Date.now()) return null;
  return entry;
}

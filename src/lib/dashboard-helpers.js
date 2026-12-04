import { PAID_STATUSES } from "@/lib/payment-sync";

export const PAID_STATUS_LIST = Array.from(PAID_STATUSES);

/**
 * Harga di database `detail_produk.harga` disimpan dalam satuan juta (mis. 31.08 = Rp 31.080.000).
 * Selalu gunakan fungsi ini agar tampilan Rupiah konsisten di seluruh dashboard & laporan.
 */
export function toIdr(hargaJuta) {
  const num = Number(hargaJuta);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 1_000_000);
}

export function isPaidStatus(status) {
  return PAID_STATUSES.has(String(status || ""));
}

export function escapeLike(value) {
  return String(value || "")
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

function getJakartaDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, d] = fmt.format(date).split("-").map(Number);
  return { y, m, d };
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatYmd(date) {
  const { y, m, d } = getJakartaDateParts(date);
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function isValidYmd(str) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(str || "").trim());
}

/**
 * Kembalikan rentang tanggal SQL (waktu Asia/Jakarta) beserta periode pembanding
 * dengan durasi hari yang sama.
 */
export function resolvePeriodBounds(period = "30d", fromParam = "", toParam = "") {
  const todayYmd = formatYmd(new Date());
  const normalized = String(period || "30d").toLowerCase();

  if (normalized === "all") {
    return {
      period: "all",
      from: null,
      to: null,
      startSql: null,
      endSql: null,
      prevStartSql: null,
      prevEndSql: null,
      days: null,
    };
  }

  let startYmd = todayYmd;
  let endYmd = todayYmd;

  if (normalized === "today") {
    startYmd = todayYmd;
    endYmd = todayYmd;
  } else if (normalized === "7d") {
    startYmd = addDaysYmd(todayYmd, -6);
    endYmd = todayYmd;
  } else if (normalized === "month") {
    const [y, m] = todayYmd.split("-");
    startYmd = `${y}-${m}-01`;
    endYmd = todayYmd;
  } else if (normalized === "custom" && isValidYmd(fromParam) && isValidYmd(toParam)) {
    startYmd = fromParam <= toParam ? fromParam : toParam;
    endYmd = fromParam <= toParam ? toParam : fromParam;
  } else {
    // default 30d
    startYmd = addDaysYmd(todayYmd, -29);
    endYmd = todayYmd;
  }

  const startMs = Date.parse(`${startYmd}T00:00:00Z`);
  const endMs = Date.parse(`${endYmd}T00:00:00Z`);
  const days = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);

  const prevEndYmd = addDaysYmd(startYmd, -1);
  const prevStartYmd = addDaysYmd(prevEndYmd, -(days - 1));

  return {
    period: normalized,
    from: startYmd,
    to: endYmd,
    startSql: `${startYmd} 00:00:00`,
    endSql: `${endYmd} 23:59:59`,
    prevStartSql: `${prevStartYmd} 00:00:00`,
    prevEndSql: `${prevEndYmd} 23:59:59`,
    days,
  };
}

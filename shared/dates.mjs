// Date-only math on integer day indices (days since 1970-01-01 UTC).
// Local wall-clock time is consulted ONLY to pick the calendar day for "today";
// every computation after that is integer arithmetic, so DST can never shift results.

export const MS_PER_DAY = 86400000;

// "YYYY-MM-DD" -> integer day index. Never `new Date("YYYY-MM-DD")` + local getters
// (UTC-parse + local-read is off-by-one west of Greenwich).
export function dayIndex(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) throw new Error(`bad ymd: ${ymd}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) / MS_PER_DAY;
}

export function ymdFromIndex(idx) {
  const d = new Date(idx * MS_PER_DAY);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

// The local calendar day the given instant falls on (per this machine's timezone).
export function todayIndex(nowMs) {
  const d = new Date(nowMs);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY;
}

// Whole weeks since plan start (week 0 = the first 7 days).
export function weekOf(idx, startIdx) {
  return Math.max(0, Math.floor((idx - startIdx) / 7));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "Nov 1" — deterministic, locale-free.
export function prettyDate(idx, { withYear = false } = {}) {
  const d = new Date(idx * MS_PER_DAY);
  const base = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return withYear ? `${base} ${d.getUTCFullYear()}` : base;
}

// "Sat Nov 1"
export function prettyDateLong(idx) {
  const d = new Date(idx * MS_PER_DAY);
  return `${DAYS[d.getUTCDay()]} ${prettyDate(idx)}`;
}

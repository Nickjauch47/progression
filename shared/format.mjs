// Display formatting. Internal math is NEVER rounded; rounding happens only here.

// 2700 -> "45 min", 4500 -> "1:15", 7200 -> "2:00"
export function fmtDuration(seconds) {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

// 300 -> "+5 min", 750 -> "+12.5 min" (one decimal, trailing .0 stripped),
// sub-minute -> "+36 sec" (fractional minutes read terribly at that scale)
export function fmtIncrement(seconds) {
  if (seconds < 57) return `+${Math.max(1, Math.round(seconds))} sec`;
  const mins = Math.round((seconds / 60) * 10) / 10;
  const s = Number.isInteger(mins) ? String(mins) : mins.toFixed(1);
  return `+${s} min`;
}

// Timer readout: 65 -> "1:05", 3665 -> "1:01:05"
export function fmtClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}

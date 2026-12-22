// Shared helpers: dates, mess cycles, money, and share calculation.

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function isoDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function addDays(iso, n) {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// A cycle starts on `startDay` of a month and ends the day before the next start.
// The cycle key is the YYYY-MM of its start month.
export function resolveCycle(dateIso, startDay = 10) {
  const day = Math.min(Math.max(Number(startDay) || 1, 1), 28);
  const d = parseIso(dateIso) || new Date();
  let y = d.getFullYear();
  let m = d.getMonth(); // 0-based
  if (d.getDate() < day) {
    m -= 1;
    if (m < 0) { m = 11; y -= 1; }
  }
  const start = new Date(y, m, day);
  const end = new Date(y, m + 1, day);
  end.setDate(end.getDate() - 1);
  const key = `${y}-${String(m + 1).padStart(2, '0')}`;
  const label = `${start.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} – ${end.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`;
  return { key, start: isoDate(start), end: isoDate(end), startDay: day, label };
}

export function cycleFromKey(key, startDay = 10) {
  if (!/^\d{4}-\d{2}$/.test(String(key || ''))) return null;
  const [y, m] = key.split('-').map(Number);
  if (m < 1 || m > 12) return null;
  const day = Math.min(Math.max(Number(startDay) || 1, 1), 28);
  const start = new Date(y, m - 1, day);
  const end = new Date(y, m, day);
  end.setDate(end.getDate() - 1);
  const label = `${start.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} – ${end.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`;
  return { key, start: isoDate(start), end: isoDate(end), startDay: day, label };
}

export function shiftCycleKey(key, delta, startDay = 10) {
  const c = cycleFromKey(key, startDay);
  const d = parseIso(c.start);
  d.setMonth(d.getMonth() + delta);
  return monthKey(d);
}

// Ordered list of the most recent cycle keys, newest first.
export function recentCycleKeys(todayIso, startDay = 10, count = 12) {
  const cur = resolveCycle(todayIso, startDay).key;
  const keys = [];
  let k = cur;
  for (let i = 0; i < count; i++) { keys.push(k); k = shiftCycleKey(k, -1, startDay); }
  return keys;
}

export function csvEscape(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows, headers) {
  const lines = [headers.map((h) => csvEscape(h.label)).join(',')];
  for (const r of rows) lines.push(headers.map((h) => csvEscape(typeof h.get === 'function' ? h.get(r) : r[h.key])).join(','));
  return lines.join('\r\n');
}

// Date helpers. Dates are plain "YYYY-MM-DD" strings so there are no time-zone surprises.
export const pad = (n) => String(n).padStart(2, "0");
export const toISO = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export function parse(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return { y, m, d };
}
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export function today() {
  const n = new Date();
  return toISO(n.getFullYear(), n.getMonth() + 1, n.getDate());
}
export function addDays(iso, n) {
  const { y, m, d } = parse(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export function diffDays(a, b) {
  const pa = parse(a), pb = parse(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}
/** Add n months to a (year, month) pair and keep a wanted day, clamped to the month length (31st -> 28th/30th). */
export function monthShift(y, m, n, day) {
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12), nm = (idx % 12) + 1;
  return toISO(ny, nm, Math.min(day, daysInMonth(ny, nm)));
}
export function addMonths(iso, n) {
  const { y, m, d } = parse(iso);
  return monthShift(y, m, n, d);
}
export const monthKey = (iso) => String(iso).slice(0, 7);
export function monthStart(key) { return `${key}-01`; }
export function monthEnd(key) {
  const [y, m] = key.split("-").map(Number);
  return toISO(y, m, daysInMonth(y, m));
}
export function shiftMonthKey(key, n) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(monthShift(y, m, n, 1));
}
export function monthsBetweenKeys(a, b) {
  const [ya, ma] = a.split("-").map(Number), [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
export function monthRange(fromKey, toKey) {
  const out = [];
  for (let k = fromKey, i = 0; k <= toKey && i < 600; k = shiftMonthKey(k, 1), i++) out.push(k);
  return out;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (key, long) => {
  const [y, m] = key.split("-").map(Number);
  return long ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1];
};
export function dayLabel(iso) {
  const { y, m, d } = parse(iso);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
export const weekday = (iso) => {
  const { y, m, d } = parse(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

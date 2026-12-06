// Tiny dependency-free SVG charts. Every function returns an SVG/HTML string; colors come from CSS variables.
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const PALETTE = ["#0ea5a4", "#6366f1", "#f59e0b", "#ef4444", "#22c55e", "#ec4899", "#0284c7", "#a855f7", "#84cc16", "#f97316", "#64748b", "#14b8a6"];

const niceMax = (v) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};
const short = (cents, cur) => {
  const v = Math.abs(cents) / 100, sign = cents < 0 ? "-" : "";
  if (v >= 1e6) return `${sign}${cur}${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e4) return `${sign}${cur}${Math.round(v / 1000)}k`;
  if (v >= 1e3) return `${sign}${cur}${(v / 1e3).toFixed(1)}k`;
  return `${sign}${cur}${Math.round(v)}`;
};

/** Donut chart with a legend. items: [{ label, value, color? }] values in cents. */
export function donut(items, { fmt, total } = {}) {
  const sum = items.reduce((s, i) => s + i.value, 0);
  if (sum <= 0) return `<p class="empty">Nothing to chart yet.</p>`;
  const R = 70, r = 44, C = 90;
  let a0 = -Math.PI / 2, paths = "";
  items.forEach((it, i) => {
    const frac = it.value / sum;
    const color = it.color || PALETTE[i % PALETTE.length];
    const a1 = a0 + frac * Math.PI * 2;
    if (frac >= 0.9999) {
      paths += `<circle cx="${C}" cy="${C}" r="${(R + r) / 2}" fill="none" stroke="${color}" stroke-width="${R - r}"><title>${esc(it.label)}: ${esc(fmt(it.value))}</title></circle>`;
    } else {
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, a) => `${(C + rad * Math.cos(a)).toFixed(2)} ${(C + rad * Math.sin(a)).toFixed(2)}`;
      paths += `<path d="M${p(R, a0)} A${R} ${R} 0 ${large} 1 ${p(R, a1)} L${p(r, a1)} A${r} ${r} 0 ${large} 0 ${p(r, a0)} Z" fill="${color}"><title>${esc(it.label)}: ${esc(fmt(it.value))} (${Math.round(frac * 100)}%)</title></path>`;
    }
    a0 = a1;
  });
  const legend = items.map((it, i) => `<li><span class="sw" style="background:${it.color || PALETTE[i % PALETTE.length]}"></span><span class="lbl">${esc(it.label)}</span><span class="val">${esc(fmt(it.value))}</span><span class="pc">${Math.round((it.value / sum) * 100)}%</span></li>`).join("");
  return `<div class="donut-wrap"><svg viewBox="0 0 180 180" class="donut" role="img" aria-label="Spending by category">${paths}<text x="${C}" y="${C - 3}" text-anchor="middle" class="donut-n">${esc(total || fmt(sum))}</text><text x="${C}" y="${C + 12}" text-anchor="middle" class="donut-s">total</text></svg><ul class="legend">${legend}</ul></div>`;
}

/** Grouped bars. groups: [{ label, values: [a, b] }], series: [{ name, color }] */
export function bars(groups, series, { fmt, currency = "$", height = 220 } = {}) {
  const W = 560, H = height, pl = 46, pr = 8, pt = 10, pb = 26;
  const max = niceMax(Math.max(1, ...groups.flatMap((g) => g.values)));
  const iw = W - pl - pr, ih = H - pt - pb, gw = iw / Math.max(1, groups.length);
  const bw = Math.min(26, (gw * 0.72) / series.length);
  let out = "";
  for (let i = 0; i <= 4; i++) {
    const y = pt + ih - (ih * i) / 4;
    out += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" class="grid"/><text x="${pl - 6}" y="${y + 3.5}" text-anchor="end" class="ax">${short((max * i) / 4, currency)}</text>`;
  }
  groups.forEach((g, gi) => {
    const x0 = pl + gi * gw + (gw - bw * series.length) / 2;
    g.values.forEach((v, si) => {
      const h = Math.max(0, (v / max) * ih);
      out += `<rect x="${(x0 + si * bw).toFixed(1)}" y="${(pt + ih - h).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${series[si].color}"><title>${esc(g.label)} – ${esc(series[si].name)}: ${esc(fmt(v))}</title></rect>`;
    });
    out += `<text x="${(pl + gi * gw + gw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(g.label)}</text>`;
  });
  const legend = series.map((s) => `<span class="key"><span class="sw" style="background:${s.color}"></span>${esc(s.name)}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(series.map((s) => s.name).join(" vs "))} by month">${out}</svg><div class="keys">${legend}</div>`;
}

/** Line / area chart. lines: [{ name, color, points: [{ label, value }] }]. */
export function lineChart(lines, { fmt, currency = "$", height = 220, area = true, xEvery = 1, zero = true } = {}) {
  const W = 560, H = height, pl = 50, pr = 10, pt = 10, pb = 26;
  const all = lines.flatMap((l) => l.points.map((p) => p.value));
  if (!all.length) return `<p class="empty">No data yet.</p>`;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi === lo) hi = lo + 100;
  const pad = (hi - lo) * 0.08; hi += pad; if (lo < 0 || !zero) lo -= pad;
  const n = Math.max(...lines.map((l) => l.points.length));
  const iw = W - pl - pr, ih = H - pt - pb;
  const X = (i) => pl + (n <= 1 ? iw / 2 : (iw * i) / (n - 1));
  const Y = (v) => pt + ih - ((v - lo) / (hi - lo)) * ih;
  let out = "";
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4, y = Y(v);
    out += `<line x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="grid"/><text x="${pl - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="ax">${short(v, currency)}</text>`;
  }
  if (lo < 0 && hi > 0) out += `<line x1="${pl}" x2="${W - pr}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="zero"/>`;
  const labels = lines.reduce((a, l) => (l.points.length > a.length ? l.points : a), []);
  labels.forEach((p, i) => { if (i % xEvery === 0 || i === labels.length - 1) out += `<text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 && labels.length > 3 ? "start" : i === labels.length - 1 && labels.length > 3 ? "end" : "middle"}" class="ax">${esc(p.label)}</text>`; });
  lines.forEach((l) => {
    const pts = l.points.map((p, i) => `${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`);
    if (!pts.length) return;
    if (area) out += `<path d="M${pts[0]} L${pts.join(" L")} L${X(l.points.length - 1).toFixed(1)},${Y(Math.max(lo, Math.min(0, hi))).toFixed(1)} L${pts[0].split(",")[0]},${Y(Math.max(lo, Math.min(0, hi))).toFixed(1)} Z" fill="${l.color}" opacity="0.12"/>`;
    out += `<polyline points="${pts.join(" ")}" fill="none" stroke="${l.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (l.points.length <= 40) l.points.forEach((p, i) => { out += `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.value).toFixed(1)}" r="3" fill="${l.color}"><title>${esc(p.label)}: ${esc(fmt(p.value))}</title></circle>`; });
    else {
      // dense series: invisible hit areas every few points for tooltips
      const step = Math.ceil(l.points.length / 30);
      l.points.forEach((p, i) => { if (i % step === 0) out += `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.value).toFixed(1)}" r="5" fill="${l.color}" opacity="0"><title>${esc(p.label)}: ${esc(fmt(p.value))}</title></circle>`; });
    }
  });
  const legend = lines.length > 1 ? `<div class="keys">${lines.map((l) => `<span class="key"><span class="sw" style="background:${l.color}"></span>${esc(l.name)}</span>`).join("")}</div>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(lines.map((l) => l.name).join(", "))}">${out}</svg>${legend}`;
}

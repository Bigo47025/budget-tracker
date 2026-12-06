import { app, fmt, catLabel, allTags, acct } from "./core.js";
import { acts, changes, esc, options, download, toast } from "./ui.js";
import * as M from "./money.js";
import { filterTxns } from "./view-transactions.js";
import { toCSV } from "./csv.js";
import { monthStart, monthEnd, monthKey, shiftMonthKey, monthRange, monthLabel, addDays, parse } from "./dates.js";
import { bars, donut, PALETTE } from "./charts.js";

const R = { preset: "6m", from: "", to: "", account: "", tag: "", tab: "month" };

function range() {
  const t = app.today, key = monthKey(t);
  switch (R.preset) {
    case "this": return [monthStart(key), monthEnd(key)];
    case "last": return [monthStart(shiftMonthKey(key, -1)), monthEnd(shiftMonthKey(key, -1))];
    case "3m": return [monthStart(shiftMonthKey(key, -2)), monthEnd(key)];
    case "12m": return [monthStart(shiftMonthKey(key, -11)), monthEnd(key)];
    case "ytd": return [`${parse(t).y}-01-01`, monthEnd(key)];
    case "all": return [app.state.transactions.reduce((m, x) => (x.date < m ? x.date : m), t), t];
    case "custom": return [R.from || addDays(t, -90), R.to || t];
    default: return [monthStart(shiftMonthKey(key, -5)), monthEnd(key)];
  }
}

export function reportData() {
  const s = app.state;
  const [from, to] = range();
  const txns = filterTxns(s.transactions, { q: "", account: R.account, category: "", tag: R.tag, type: "", from, to, min: "", max: "", uncleared: false });
  return { from, to, txns };
}

export function renderReports() {
  const s = app.state;
  const { from, to, txns } = reportData();
  const months = monthRange(monthKey(from), monthKey(to));
  const per = months.map((k) => M.monthTotals(txns, s.categories, k));
  const tot = M.totalsForRange(txns, s.categories, from, to);
  const income = M.sumMap(tot.incomeByCat), spending = M.sumMap(tot.spendByCat);
  let body = "";
  if (R.tab === "month") {
    body = `<section class="card"><h3>Income vs spending by month</h3>${bars(per.map((m) => ({ label: monthLabel(m.key) + (months.length > 12 ? " " + m.key.slice(2, 4) : ""), values: [m.income, m.spending] })), [{ name: "Income", color: "var(--good)" }, { name: "Spending", color: "var(--accent2)" }], { fmt, currency: s.settings.currency })}</section>
    <section class="card flush"><table class="rep"><thead><tr><th>Month</th><th class="r">Income</th><th class="r">Spending</th><th class="r">Net</th><th class="r">Saved</th></tr></thead><tbody>${per.map((m) => `<tr><td>${monthLabel(m.key, true)}</td><td class="r pos">${fmt(m.income)}</td><td class="r">${fmt(m.spending)}</td><td class="r ${m.net < 0 ? "neg" : "pos"}">${fmt(m.net, { sign: true })}</td><td class="r">${m.income > 0 ? Math.round((m.net / m.income) * 100) + "%" : "–"}</td></tr>`).join("")}</tbody><tfoot><tr><th>Total</th><th class="r">${fmt(income)}</th><th class="r">${fmt(spending)}</th><th class="r">${fmt(income - spending, { sign: true })}</th><th class="r">${income > 0 ? Math.round(((income - spending) / income) * 100) + "%" : "–"}</th></tr></tfoot></table></section>`;
  } else if (R.tab === "category") {
    const list = [...tot.spendTop.entries()].filter(([, v]) => v !== 0).sort((a, b) => b[1] - a[1]);
    const items = list.slice(0, 9).map(([id, v], i) => ({ label: id === "none" ? "Uncategorized" : catLabel(id), value: Math.max(0, v), color: PALETTE[i] }));
    const rest = list.slice(9).reduce((t, [, v]) => t + v, 0);
    if (rest > 0) items.push({ label: "Other", value: rest, color: PALETTE[10] });
    const n = Math.max(1, months.length);
    body = `<section class="card"><h3>Spending by category</h3>${donut(items, { fmt })}</section>
    <section class="card flush"><table class="rep"><thead><tr><th>Category</th><th class="r">Spent</th><th class="r">Share</th><th class="r">Per month</th></tr></thead><tbody>${list.map(([id, v]) => {
      const subs = s.categories.filter((c) => c.parentId === id).map((c) => [c, tot.spendByCat.get(c.id) || 0]).filter(([, x]) => x !== 0);
      return `<tr><td><button class="link-plain" data-act="drill" data-cat="${esc(id)}">${esc(id === "none" ? "Uncategorized" : catLabel(id))}</button>${subs.length ? `<small>${subs.map(([c, x]) => `${esc(c.name)} ${fmt(x)}`).join(" · ")}</small>` : ""}</td><td class="r">${fmt(v)}</td><td class="r">${spending ? Math.round((v / spending) * 100) : 0}%</td><td class="r">${fmt(Math.round(v / n))}</td></tr>`;
    }).join("") || `<tr><td colspan="4" class="empty">No spending in this range.</td></tr>`}</tbody></table></section>
    ${[...tot.incomeTop.entries()].length ? `<section class="card flush"><table class="rep"><thead><tr><th>Income source</th><th class="r">Received</th></tr></thead><tbody>${[...tot.incomeTop.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => `<tr><td>${esc(id === "none" ? "Uncategorized" : catLabel(id))}</td><td class="r pos">${fmt(v)}</td></tr>`).join("")}</tbody></table></section>` : ""}`;
  } else {
    const tags = [...M.totalsByTag(txns, s.categories, from, to).entries()].sort((a, b) => b[1] - a[1]);
    body = `<section class="card flush"><table class="rep"><thead><tr><th>Tag</th><th class="r">Spent</th></tr></thead><tbody>${tags.map(([t, v]) => `<tr><td>${t.startsWith("(") ? esc(t) : `<button class="link-plain" data-act="drill-tag" data-tag="${esc(t)}">#${esc(t)}</button>`}</td><td class="r">${fmt(v)}</td></tr>`).join("") || `<tr><td colspan="2" class="empty">No tagged spending in this range.</td></tr>`}</tbody></table></section>
    <p class="muted small">A transaction with several tags counts toward each of them, so tag totals can add up to more than your spending.</p>`;
  }
  return `
  <div class="row between wrap gap"><h2>Reports</h2><button class="btn" data-act="export-report">Export this report (CSV)</button></div>
  <section class="card filters"><div class="filter-grid">
    <label>Period<select data-change="rep" name="preset">${options([["this", "This month"], ["last", "Last month"], ["3m", "Last 3 months"], ["6m", "Last 6 months"], ["12m", "Last 12 months"], ["ytd", "Year to date"], ["all", "All time"], ["custom", "Custom…"]], R.preset)}</select></label>
    ${R.preset === "custom" ? `<label>From<input type="date" data-change="rep" name="from" value="${esc(R.from || from)}"></label><label>To<input type="date" data-change="rep" name="to" value="${esc(R.to || to)}"></label>` : ""}
    <label>Account<select data-change="rep" name="account">${options(s.accounts.map((a) => [a.id, a.name]), R.account, { empty: "All accounts" })}</select></label>
    <label>Tag<select data-change="rep" name="tag">${options(allTags().map((t) => [t, "#" + t]), R.tag, { empty: "Any tag" })}</select></label>
  </div></section>
  <div class="kpis three"><div class="kpi good"><span class="k-label">Income</span><span class="k-value">${fmt(income)}</span><span class="k-sub">${esc(from)} to ${esc(to)}</span></div><div class="kpi"><span class="k-label">Spending</span><span class="k-value">${fmt(spending)}</span><span class="k-sub">${txns.filter((t) => !t.transferId).length} transactions</span></div><div class="kpi ${income - spending < 0 ? "bad" : ""}"><span class="k-label">Net</span><span class="k-value">${fmt(income - spending, { sign: true })}</span><span class="k-sub">${income > 0 ? Math.round(((income - spending) / income) * 100) + "% of income saved" : ""}</span></div></div>
  <div class="seg tabs2" role="tablist">${[["month", "By month"], ["category", "By category"], ["tag", "By tag"]].map(([k, l]) => `<button role="tab" class="${R.tab === k ? "on" : ""}" data-act="rep-tab" data-tab="${k}">${l}</button>`).join("")}</div>
  ${body}`;
}

changes.rep = (el) => { R[el.name] = el.value; app.render(); };
acts["rep-tab"] = (el) => { R.tab = el.dataset.tab; app.render(); };
acts.drill = (el) => {
  const [from, to] = range();
  app.filters = { q: "", account: R.account, category: el.dataset.cat === "none" ? "__none" : el.dataset.cat, tag: R.tag, type: "", from, to, min: "", max: "", uncleared: false };
  location.hash = "#/transactions";
};
acts["drill-tag"] = (el) => {
  const [from, to] = range();
  app.filters = { q: "", account: R.account, category: "", tag: el.dataset.tag, type: "", from, to, min: "", max: "", uncleared: false };
  location.hash = "#/transactions";
};
acts["export-report"] = () => {
  const s = app.state, { from, to, txns } = reportData();
  let rows;
  if (R.tab === "month") {
    rows = [["Month", "Income", "Spending", "Net"]];
    for (const k of monthRange(monthKey(from), monthKey(to))) { const m = M.monthTotals(txns, s.categories, k); rows.push([k, (m.income / 100).toFixed(2), (m.spending / 100).toFixed(2), (m.net / 100).toFixed(2)]); }
  } else if (R.tab === "category") {
    const t = M.totalsForRange(txns, s.categories, from, to);
    rows = [["Category", "Spent"], ...[...t.spendTop.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => [id === "none" ? "Uncategorized" : catLabel(id), (v / 100).toFixed(2)])];
  } else {
    rows = [["Tag", "Spent"], ...[...M.totalsByTag(txns, s.categories, from, to).entries()].map(([t, v]) => [t, (v / 100).toFixed(2)])];
  }
  download(`report-${R.tab}-${from}-to-${to}.csv`, toCSV(rows), "text/csv");
  toast("Report exported.");
};

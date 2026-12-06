import { app, fmt, catLabel, acct, effectiveDebts } from "./core.js";
import { acts, esc } from "./ui.js";
import * as M from "./money.js";
import { monthKey, shiftMonthKey, monthLabel, monthRange, dayLabel, diffDays, addDays } from "./dates.js";
import { donut, bars, lineChart, PALETTE } from "./charts.js";

export function welcome() {
  return `<section class="card hero">
    <h2>Welcome. Your budget, on your device.</h2>
    <p>This tracker runs entirely in your browser. There is no account, no server and no tracking. Everything you enter is stored on this device only.</p>
    <div class="row gap wrap">
      <button class="btn primary" data-act="load-sample">Load sample data</button>
      <button class="btn" data-act="account-new">Add my first account</button>
      <button class="btn" data-act="import-csv">Import a bank CSV</button>
      <button class="btn" data-act="restore-open">Restore a backup</button>
    </div>
    <p class="muted small">The sample data is invented (made-up people, shops and amounts) so you can explore every screen first. You can clear it with one click.</p>
  </section>
  <ul class="intro-grid" aria-label="What is inside">
    <li><strong>Budget</strong><span>Give every category a monthly amount and watch what is left as you spend.</span></li>
    <li><strong>Bills</strong><span>Bills and paychecks by month, plus everything coming up in the next 45 days.</span></li>
    <li><strong>Goals and debt</strong><span>Savings goals with progress, and a payoff planner that compares ways to clear your debts.</span></li>
    <li><strong>Reports</strong><span>Spending by category and income versus spending, month by month.</span></li>
  </ul>`;
}

export function renderDashboard() {
  const s = app.state;
  if (!s.accounts.length && !s.transactions.length) return welcome();
  const { today } = app;
  const key = monthKey(today);
  const cur = M.monthTotals(s.transactions, s.categories, key);
  const nw = M.netWorth(s.accounts, s.transactions, today);
  const nwPrev = M.netWorth(s.accounts, s.transactions, addDays(today, -30));
  const startKey = monthKey(s.transactions.reduce((m, t) => (t.date < m ? t.date : m), today));
  const ov = M.budgetOverview({ budgets: s.budgets, txns: s.transactions, categories: s.categories, key, startKey });
  const hasBudget = ov.totalBudgeted > 0;
  const budgetedRows = ov.rows.filter((r) => r.available > 0 || r.spent > 0);
  const leftTotal = budgetedRows.reduce((t, r) => t + r.left, 0);
  const rate = cur.income > 0 ? Math.round(((cur.income - cur.spending) / cur.income) * 100) : null;

  // alerts
  const alerts = [];
  for (const r of ov.rows.filter((r) => r.level === "danger")) alerts.push({ cls: "bad", text: `${r.cat.name} is over budget by ${fmt(-r.left)}` });
  for (const r of ov.rows.filter((r) => r.level === "warn" && r.left > 0)) alerts.push({ cls: "warn", text: `${r.cat.name}: ${fmt(r.left)} left (${Math.round(r.pct * 100)}% used)` });
  const fc90 = M.forecast({ accounts: s.accounts, txns: s.transactions, rules: s.recurring, todayISO: today, days: 30, everyday: s.settings.forecastEveryday });
  if (fc90.low.balance < 0) alerts.unshift({ cls: "bad", text: `Cash is forecast to dip below zero on ${dayLabel(fc90.low.date)} (${fmt(fc90.low.balance)})` });
  const soon = upcoming(7);
  for (const b of soon.filter((x) => x.amount < 0).slice(0, 3)) alerts.push({ cls: "info", text: `${b.name} ${fmt(-b.amount)} due ${rel(b.date)}` });

  // charts
  const months = monthRange(shiftMonthKey(key, -5), key);
  const monthData = months.map((k) => M.monthTotals(s.transactions, s.categories, k));
  const barsHtml = bars(monthData.map((m) => ({ label: monthLabel(m.key), values: [m.income, m.spending] })),
    [{ name: "Income", color: "var(--good)" }, { name: "Spending", color: "var(--accent2)" }], { fmt, currency: s.settings.currency });
  const spendItems = [...cur.spendTop.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const top = spendItems.slice(0, 7).map(([id, v], i) => ({ label: id === "none" ? "Uncategorized" : catLabel(id), value: v, color: PALETTE[i] }));
  const rest = spendItems.slice(7).reduce((t, [, v]) => t + v, 0);
  if (rest > 0) top.push({ label: "Other", value: rest, color: PALETTE[10] });
  const earliest = [...s.accounts.map((a) => a.openingDate).filter(Boolean), ...s.transactions.map((t) => t.date)].reduce((m, d) => (d < m ? d : m), today);
  let nwSeries = M.netWorthSeries(s.accounts, s.transactions, 12, today).filter((p) => p.key >= monthKey(earliest));
  if (nwSeries.length < 2) nwSeries = M.netWorthSeries(s.accounts, s.transactions, 2, today);
  const nwChart = lineChart([{ name: "Net worth", color: "var(--accent)", points: nwSeries.map((p) => ({ label: monthLabel(p.key), value: p.net })) }], { fmt, currency: s.settings.currency });
  const fc = M.forecast({ accounts: s.accounts, txns: s.transactions, rules: s.recurring, todayISO: today, days: app.forecastDays, everyday: s.settings.forecastEveryday });
  const fcChart = lineChart([{ name: "Projected cash", color: "var(--accent2)", points: fc.series.map((p, i) => ({ label: i === 0 ? "Today" : dayLabel(p.date).replace(/, \d{4}/, ""), value: p.balance })) }],
    { fmt, currency: s.settings.currency, xEvery: Math.ceil(fc.series.length / 6) });

  const goals = s.goals.slice(0, 3).map((g) => {
    const st = M.goalStatus(g, today);
    return `<li><div class="row between"><b>${esc(g.name)}</b><span class="muted">${fmt(g.saved || 0)} / ${fmt(g.target)}</span></div>${bar(st.pct, st.done ? "ok" : "accent")}</li>`;
  }).join("");

  const debts = effectiveDebts();
  const debtTotal = debts.reduce((t, d) => t + d.balance, 0);

  return `
  <div class="kpis">
    ${kpi("Net worth", fmt(nw.net), delta(nw.net - nwPrev.net) + " vs 30 days ago", nw.net < 0 ? "bad" : "")}
    ${kpi("Income this month", fmt(cur.income), `${monthLabel(key, true)}`, "good")}
    ${kpi("Spent this month", fmt(cur.spending), rate === null ? "No income yet" : `Savings rate ${rate}%`, "")}
    ${kpi("Left to spend", hasBudget ? fmt(leftTotal) : "No budget", hasBudget ? `across ${budgetedRows.length} budgets` : "Set one on the Budget tab", leftTotal < 0 ? "bad" : "")}
  </div>
  ${alerts.length ? `<section class="card"><h3>Heads up</h3><ul class="alerts">${alerts.slice(0, 6).map((a) => `<li class="${a.cls}">${esc(a.text)}</li>`).join("")}</ul></section>` : ""}
  <div class="grid2">
    <section class="card"><h3>Income vs spending</h3>${barsHtml}</section>
    <section class="card"><h3>Spending by category <span class="muted small">${monthLabel(key, true)}</span></h3>${donut(top, { fmt })}</section>
    <section class="card"><h3>Net worth over time</h3>${nwChart}<p class="muted small">Assets ${fmt(nw.assets)} · Debts ${fmt(nw.liabilities)}</p></section>
    <section class="card">
      <div class="row between wrap"><h3>Cash-flow forecast</h3>
        <div class="seg" role="group" aria-label="Forecast length">${[30, 60, 90].map((d) => `<button class="${app.forecastDays === d ? "on" : ""}" data-act="forecast-days" data-days="${d}">${d} days</button>`).join("")}</div></div>
      ${fcChart}
      <p class="muted small">Starts at ${fmt(fc.start)}, ends near <b>${fmt(fc.end)}</b>. Lowest point ${fmt(fc.low.balance)} on ${dayLabel(fc.low.date)}. Uses your recurring items${s.settings.forecastEveryday ? ` plus about ${fmt(fc.dailyAllowance)} a day of everyday spending` : ""}.</p>
    </section>
    <section class="card"><h3>Coming up</h3>${upcomingList(upcoming(21).slice(0, 6))}<p><button class="link" data-go="bills">All bills and paychecks →</button></p></section>
    <section class="card"><h3>Savings goals</h3>${goals ? `<ul class="plain">${goals}</ul>` : `<p class="empty">No goals yet.</p>`}<p><button class="link" data-go="goals">Goals →</button>${debtTotal > 0 ? ` <span class="muted small">· Debt ${fmt(debtTotal)}</span> <button class="link" data-go="debt">Payoff plan →</button>` : ""}</p></section>
  </div>`;
}

export function kpi(label, value, sub, cls) {
  return `<div class="kpi ${cls || ""}"><span class="k-label">${esc(label)}</span><span class="k-value">${esc(value)}</span><span class="k-sub">${esc(sub)}</span></div>`;
}
const delta = (c) => (c === 0 ? "No change" : `${c > 0 ? "▲" : "▼"} ${fmt(Math.abs(c))}`);
export function bar(pct, level) {
  return `<div class="bar ${level}" role="progressbar" aria-valuenow="${Math.round(Math.min(1, pct) * 100)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.max(0, Math.min(1, pct)) * 100}%"></span></div>`;
}
export const rel = (iso) => {
  const d = diffDays(app.today, iso);
  return d === 0 ? "today" : d === 1 ? "tomorrow" : d < 0 ? `${-d} days ago` : `in ${d} days`;
};

/** Upcoming recurring items (bills, paychecks, transfers) in the next n days, soonest first. */
export function upcoming(days, from) {
  const s = app.state;
  const start = from || addDays(app.today, 1);
  const out = [];
  for (const r of s.recurring) {
    if (r.paused) continue;
    for (const date of M.occurrences(r, start, addDays(start, days))) {
      out.push({ date, name: r.name, amount: r.toAccountId ? -Math.abs(r.amount) : r.amount, rule: r, transfer: !!r.toAccountId });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
export function upcomingList(items) {
  if (!items.length) return `<p class="empty">Nothing scheduled. Add recurring bills and paychecks on the Bills tab.</p>`;
  return `<ul class="plain due">${items.map((b) => `<li><span class="due-date">${esc(dayLabel(b.date).replace(/, \d{4}/, ""))}</span><span class="due-name">${esc(b.name)}<small>${esc(rel(b.date))}${b.transfer ? " · transfer" : ""}${acct(b.rule.accountId) ? " · " + esc(acct(b.rule.accountId).name) : ""}</small></span><span class="${b.amount < 0 ? "neg" : "pos"}">${fmt(b.amount)}</span></li>`).join("")}</ul>`;
}

acts["forecast-days"] = (el) => { app.forecastDays = Number(el.dataset.days); app.render(); };

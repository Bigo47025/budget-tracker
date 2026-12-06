import { app, fmt, commit, newId, effectiveDebts, accounts, snapshot, restore } from "./core.js";
import { acts, forms, changes, esc, openModal, closeModal, toast, $, val } from "./ui.js";
import * as M from "./money.js";
import { dayLabel, monthLabel, monthKey, addMonths } from "./dates.js";
import { lineChart } from "./charts.js";
import { kpi } from "./view-dashboard.js";

export function renderDebt() {
  const s = app.state;
  const debts = effectiveDebts();
  const live = debts.filter((d) => d.balance > 0);
  const total = live.reduce((t, d) => t + d.balance, 0);
  const minTotal = live.reduce((t, d) => t + d.minPayment, 0);
  const cmp = live.length ? M.comparePayoff(live, s.debtExtra || 0, app.today) : null;
  return `
  <div class="row between wrap gap"><h2>Debt payoff planner</h2><div class="row gap wrap"><button class="btn" data-act="debt-from-cards">Add my credit cards</button><button class="btn primary" data-act="debt-new">+ Add a debt</button></div></div>
  <section class="card"><h3>Your debts</h3>
    ${debts.length ? `<div class="tablewrap"><table class="rules"><thead><tr><th>Debt</th><th class="r">Balance</th><th class="r">APR</th><th class="r">Minimum / mo</th><th></th></tr></thead><tbody>${debts.map((d) => `<tr><td><b>${esc(d.name)}</b>${d.accountId ? `<small>Balance follows your account</small>` : ""}</td><td class="r">${fmt(d.balance)}</td><td class="r">${d.apr}%</td><td class="r">${fmt(d.minPayment)}</td><td class="r"><button class="btn small" data-act="debt-edit" data-id="${esc(d.id)}">Edit</button></td></tr>`).join("")}</tbody></table></div>
    <p class="muted small">Total ${fmt(total)} · minimums ${fmt(minTotal)} a month</p>` : `<p class="empty">Add loans and cards with their balance, interest rate (APR) and minimum payment to compare payoff strategies.</p>`}
    <label class="extra">Extra to pay each month on top of minimums <input class="money-in" type="text" inputmode="decimal" data-change="debt-extra" value="${((s.debtExtra || 0) / 100).toFixed(2)}" aria-label="Extra monthly payment"></label>
  </section>
  ${cmp ? results(cmp, live) : ""}
  <p class="muted small">How it works: each month interest (APR ÷ 12) is added, every minimum is paid, and all remaining money (extra plus the minimums of debts already cleared) goes to one target debt. <b>Snowball</b> targets the smallest balance first for quick wins. <b>Avalanche</b> targets the highest interest rate first and usually costs the least. Estimates assume fixed rates and no new charges.</p>`;
}

function results(c, live) {
  const sn = c.snowball, av = c.avalanche, mn = c.minimum;
  const best = av.totalInterest <= sn.totalInterest ? "avalanche" : "snowball";
  const when = (r) => (r.neverPaysOff ? `<b class="badc">Never (payments do not cover interest)</b>` : `<b>${esc(dayLabel(r.payoffDate).replace(/\d+, /, ""))}</b> <small class="muted">(${Math.floor(r.months / 12)}y ${r.months % 12}m)</small>`);
  const card = (r, title, blurb) => `<section class="card strat ${best === r.strategy ? "best" : ""}"><div class="row between"><h3>${title}</h3>${best === r.strategy && av.totalInterest !== sn.totalInterest ? `<span class="chip good">Cheapest</span>` : ""}</div><p class="muted small">${blurb}</p>
    <dl class="facts"><div><dt>Debt-free</dt><dd>${when(r)}</dd></div><div><dt>Total interest</dt><dd>${fmt(r.totalInterest)}</dd></div><div><dt>Total paid</dt><dd>${fmt(r.totalPaid)}</dd></div></dl>
    <ol class="order">${r.order.map((id) => { const d = live.find((x) => x.id === id); const p = r.perDebt.find((x) => x.id === id); return `<li><span>${esc(d.name)}</span><small>${p && p.date ? "paid off " + esc(monthLabel(monthKey(p.date), true)) : "not paid off"}</small></li>`; }).join("")}</ol></section>`;
  const horizon = Math.min(Math.max(mn.neverPaysOff ? 120 : mn.months, sn.months, av.months, 12), 120);
  const pt = (r) => Array.from({ length: horizon + 1 }, (_, i) => ({ label: i === 0 ? "Now" : monthLabel(monthKey(addMonths(app.today, i)), true), value: (r.series[Math.min(i, r.series.length - 1)] || { balance: 0 }).balance }));
  const chart = lineChart([
    { name: "Minimums only", color: "var(--muted-line)", points: pt(mn) },
    { name: "Snowball", color: "var(--accent2)", points: pt(sn) },
    { name: "Avalanche", color: "var(--accent)", points: pt(av) }
  ], { fmt, currency: app.state.settings.currency, area: false, xEvery: Math.ceil(horizon / 6), zero: true });
  const saved = c.interestSavedByAvalanche;
  return `<section class="card callout">
      <h3>The comparison</h3>
      <p>${saved > 0 ? `Avalanche saves <b>${fmt(saved)}</b> of interest${c.monthsSavedByAvalanche > 0 ? ` and finishes <b>${c.monthsSavedByAvalanche} month${c.monthsSavedByAvalanche === 1 ? "" : "s"}</b> sooner` : ""} than snowball.` : saved < 0 ? `Snowball happens to be cheaper by ${fmt(-saved)} here.` : "Both strategies cost the same for these debts."} ${c.interestSavedVsMinimum > 0 ? `Versus paying only the minimums, your plan saves <b>${fmt(c.interestSavedVsMinimum)}</b> of interest.` : ""}</p>
    </section>
    <div class="grid2">${card(sn, "Snowball", "Smallest balance first. Quick wins keep you motivated.")}${card(av, "Avalanche", "Highest interest rate first. Mathematically cheapest.")}</div>
    <section class="card"><h3>Total debt over time</h3>${chart}</section>
    <div class="kpis three">${kpi("Minimums only", mn.neverPaysOff ? "Never" : dayLabel(mn.payoffDate).replace(/\d+, /, ""), `${fmt(mn.totalInterest)} interest`, "")}${kpi("Snowball", sn.neverPaysOff ? "Never" : dayLabel(sn.payoffDate).replace(/\d+, /, ""), `${fmt(sn.totalInterest)} interest`, "")}${kpi("Avalanche", av.neverPaysOff ? "Never" : dayLabel(av.payoffDate).replace(/\d+, /, ""), `${fmt(av.totalInterest)} interest`, "good")}</div>`;
}

changes["debt-extra"] = (el) => { app.state.debtExtra = Math.max(0, M.parseAmount(el.value) || 0); commit(); };

acts["debt-new"] = () => debtForm(null);
acts["debt-edit"] = (el) => debtForm(el.dataset.id);
acts["debt-from-cards"] = () => {
  const s = app.state;
  let n = 0;
  for (const a of s.accounts.filter((x) => x.type === "credit" && !x.closed)) {
    if (s.debts.some((d) => d.accountId === a.id)) continue;
    s.debts.push({ id: newId(), name: a.name, accountId: a.id, balance: 0, apr: a.apr || 20, minPayment: a.minPayment || 2500 });
    n++;
  }
  toast(n ? `Added ${n} credit card${n === 1 ? "" : "s"}. Check the APR and minimum.` : "No new credit-card accounts to add.");
  commit();
};
function debtForm(id) {
  const d = id ? app.state.debts.find((x) => x.id === id) : null;
  const eff = d ? effectiveDebts().find((x) => x.id === id) : null;
  openModal(d ? "Edit debt" : "Add a debt", `
  <form data-submit="debt"><input type="hidden" name="id" value="${esc(id || "")}">
    <div class="form-grid">
      <label class="wide2">Name<input name="name" required value="${esc(d ? d.name : "")}" placeholder="Car loan"></label>
      ${d && d.accountId ? `<p class="muted small wide2">Balance follows the linked account (${fmt(eff.balance)}). Change the account itself to change it.</p>` : `<label>Current balance<input name="balance" required inputmode="decimal" value="${d ? (d.balance / 100).toFixed(2) : ""}" placeholder="0.00"></label>`}
      <label>APR %<input name="apr" required inputmode="decimal" value="${d ? d.apr : ""}" placeholder="19.99"></label>
      <label>Minimum payment / month<input name="min" required inputmode="decimal" value="${d ? (d.minPayment / 100).toFixed(2) : ""}" placeholder="0.00"></label>
    </div>
    <p class="form-error" role="alert" hidden></p>
    <div class="row between modal-actions">${d ? `<button type="button" class="btn danger" data-act="debt-delete" data-id="${esc(id)}">Delete</button>` : "<span></span>"}<div class="row gap"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Save</button></div></div>
  </form>`);
}
forms.debt = (form) => {
  const err = (m) => { const e = $(".form-error", form); e.textContent = m; e.hidden = false; };
  const id = val(form, "id"), old = id ? app.state.debts.find((x) => x.id === id) : null;
  const apr = Number(val(form, "apr").replace(/[^0-9.]/g, ""));
  const min = M.parseAmount(val(form, "min"));
  const bal = old && old.accountId ? 0 : M.parseAmount(val(form, "balance"));
  if (!Number.isFinite(apr) || apr < 0 || apr > 100) return err("APR should be between 0 and 100.");
  if (min === null || min < 0) return err("Enter the minimum payment.");
  if (bal === null || bal < 0) return err("Enter the current balance.");
  const debt = { ...(old || {}), id: id || newId(), name: val(form, "name").trim(), apr, minPayment: min, balance: old && old.accountId ? 0 : bal };
  if (old) app.state.debts = app.state.debts.map((x) => (x.id === id ? debt : x)); else app.state.debts.push(debt);
  closeModal(); toast("Debt saved."); commit();
};
acts["debt-delete"] = (el) => { const snap = snapshot(); app.state.debts = app.state.debts.filter((d) => d.id !== el.dataset.id); closeModal(); commit(); toast("Debt removed.", { label: "Undo", onAction: () => restore(snap), ms: 8000 }); };

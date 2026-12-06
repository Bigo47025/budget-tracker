import { app, fmt, commit, catLabel, snapshot, restore, firstMonthKey } from "./core.js";
import { acts, changes, esc, toast, options } from "./ui.js";
import * as M from "./money.js";
import { monthLabel, shiftMonthKey, monthKey } from "./dates.js";
import { bar } from "./view-dashboard.js";

const expanded = new Set();
const applyAll = { on: true };

export function renderBudget() {
  const s = app.state, key = app.month;
  const ov = M.budgetOverview({ budgets: s.budgets, txns: s.transactions, categories: s.categories, key, startKey: firstMonthKey() < key ? firstMonthKey() : key });
  const planned = s.settings.plannedIncome[key] !== undefined ? s.settings.plannedIncome[key] : s.settings.plannedIncomeDefault;
  const ta = M.toAssign({ plannedIncome: planned === undefined ? null : planned, actualIncome: ov.income, totalBudgeted: ov.totalBudgeted });
  const usingActual = planned === undefined || planned === null;
  const msg = ta.unassigned === 0 ? `<span class="ok">Every dollar has a job ✓</span>` : ta.unassigned > 0 ? `<span class="warnc">${fmt(ta.unassigned)} still to assign</span>` : `<span class="badc">Over-assigned by ${fmt(-ta.unassigned)}</span>`;
  const none = ov.totals.spendTop.get("none") || 0;
  const rows = ov.rows.filter((r) => r.budgeted > 0 || r.spent > 0 || r.carry !== 0 || expanded.size >= 0);
  const left = ov.rows.reduce((t, r) => t + (r.available > 0 || r.spent > 0 ? r.left : 0), 0);

  return `
  <div class="row between wrap gap">
    <h2>Budget</h2>
    <div class="month-nav"><button class="btn small" data-act="month-prev" aria-label="Previous month">◀</button><b>${monthLabel(key, true)}</b><button class="btn small" data-act="month-next" aria-label="Next month">▶</button>${key !== monthKey(app.today) ? `<button class="btn small" data-act="month-now">This month</button>` : ""}</div>
  </div>
  <section class="card zero">
    <div class="zero-grid">
      <div><span class="k-label">${usingActual ? "Income received" : "Planned income"}</span>
        <div class="row gap"><input class="money-in" id="planned-income" aria-label="Planned income for the month" data-change="planned-income" type="text" inputmode="decimal" value="${(ta.basis / 100).toFixed(2)}"></div>
        <small class="muted">${usingActual ? "Type the income you expect to plan ahead." : `<button class="link" data-act="plan-actual">Use actual income (${fmt(ov.income)})</button>`}</small></div>
      <div><span class="k-label">Assigned to budgets</span><div class="big">${fmt(ov.totalBudgeted)}</div><small>${msg}</small></div>
      <div><span class="k-label">Spent so far</span><div class="big">${fmt(ov.totalSpent + none)}</div><small class="muted">${fmt(ov.income)} income received</small></div>
      <div><span class="k-label">Left to spend</span><div class="big ${left < 0 ? "badc" : ""}">${fmt(left)}</div><small class="muted">in budgeted categories</small></div>
    </div>
  </section>
  <div class="row between wrap gap tools">
    <label class="check"><input type="checkbox" ${applyAll.on ? "checked" : ""} data-change="apply-all"> Changes apply to every month <small class="muted">(untick to change ${monthLabel(key)} only)</small></label>
    <div class="row gap wrap"><button class="btn small" data-act="copy-prev-month">Copy ${monthLabel(shiftMonthKey(key, -1))} budget</button><button class="btn small" data-act="reset-month">Reset ${monthLabel(key)} overrides</button></div>
  </div>
  <section class="card flush">
    <div class="brow head"><span>Category</span><span>Budgeted</span><span>Spent</span><span>Left to spend</span></div>
    ${rows.map((r) => budgetRow(r, ov)).join("")}
    ${none > 0 ? `<div class="brow"><div class="b-name"><span>Uncategorized</span><small class="muted">Give these transactions a category</small></div><div class="b-amt muted">–</div><div class="b-spent">${fmt(none)}</div><div class="b-left"></div></div>` : ""}
  </section>
  <p class="muted small">Zero-based budgeting: give every dollar of income a job until “still to assign” hits zero. <b>Rollover</b> carries what is left in an envelope into next month (“surplus only”), or carries overspending too (“surplus and overspending”). Bars turn amber at 80% used and red when you go over.</p>`;
}

function budgetRow(r, ov) {
  const s = app.state;
  const subs = s.categories.filter((c) => c.parentId === r.catId);
  const open = expanded.has(r.catId);
  const subSpend = subs.map((c) => [c, ov.totals.spendByCat.get(c.id) || 0]).filter(([, v]) => v !== 0);
  const direct = ov.totals.spendByCat.get(r.catId) || 0;
  const leftTxt = r.available <= 0 && r.spent === 0 ? `<span class="muted">–</span>` : r.left >= 0 ? `<b>${fmt(r.left)}</b> left` : `<b class="badc">${fmt(-r.left)}</b> over`;
  const level = r.available <= 0 && r.spent === 0 ? "none" : r.level;
  return `<div class="brow ${level}">
    <div class="b-name"><button class="toggle" data-act="b-toggle" data-cat="${esc(r.catId)}" aria-expanded="${open}">${subs.length ? (open ? "▾" : "▸") : "•"} ${esc(r.cat.name)}</button>
      <small class="muted">${r.carry !== 0 ? `${r.carry > 0 ? "+" : ""}${fmt(r.carry)} rolled in · ` : ""}<select class="mini" data-change="budget-roll" data-cat="${esc(r.catId)}" aria-label="Rollover for ${esc(r.cat.name)}">${options([["none", "No rollover"], ["surplus", "Roll over surplus"], ["all", "Roll over surplus and overspending"]], r.rollover)}</select></small></div>
    <div class="b-amt"><input class="money-in" aria-label="Budget for ${esc(r.cat.name)}" data-change="budget-amt" data-cat="${esc(r.catId)}" type="text" inputmode="decimal" value="${(r.budgeted / 100).toFixed(2)}"></div>
    <div class="b-spent">${fmt(r.spent)}</div>
    <div class="b-left">${bar(r.available > 0 ? r.spent / r.available : r.spent > 0 ? 1 : 0, level)}<span class="b-left-t">${leftTxt}</span></div>
    ${open ? `<div class="b-subs">${subSpend.length || direct ? subSpend.map(([c, v]) => `<div><span>${esc(c.name)}</span><span>${fmt(v)}</span></div>`).join("") + (direct ? `<div><span>${esc(r.cat.name)} (general)</span><span>${fmt(direct)}</span></div>` : "") : `<div class="muted">Nothing spent here this month.</div>`}</div>` : ""}
  </div>`;
}

acts["month-prev"] = () => { app.month = shiftMonthKey(app.month, -1); app.render(); };
acts["month-next"] = () => { app.month = shiftMonthKey(app.month, 1); app.render(); };
acts["month-now"] = () => { app.month = monthKey(app.today); app.render(); };
acts["b-toggle"] = (el) => { const id = el.dataset.cat; expanded.has(id) ? expanded.delete(id) : expanded.add(id); app.render(); };
changes["apply-all"] = (el) => { applyAll.on = el.checked; app.render(); };
changes["budget-amt"] = (el) => {
  const c = M.parseAmount(el.value);
  const s = app.state;
  const b = (s.budgets[el.dataset.cat] = s.budgets[el.dataset.cat] || { amount: 0, rollover: "none", months: {} });
  b.months = b.months || {};
  const v = Math.max(0, Math.abs(c || 0));
  if (applyAll.on) { b.amount = v; delete b.months[app.month]; for (const k of Object.keys(b.months)) if (k > app.month) delete b.months[k]; }
  else b.months[app.month] = v;
  commit();
};
changes["budget-roll"] = (el) => {
  const s = app.state;
  const b = (s.budgets[el.dataset.cat] = s.budgets[el.dataset.cat] || { amount: 0, rollover: "none", months: {} });
  b.rollover = el.value;
  commit();
};
changes["planned-income"] = (el) => {
  const c = M.parseAmount(el.value);
  const s = app.state;
  if (applyAll.on && c !== null) s.settings.plannedIncomeDefault = Math.abs(c);
  if (c !== null) s.settings.plannedIncome[app.month] = Math.abs(c);
  if (applyAll.on) delete s.settings.plannedIncome[app.month];
  commit();
};
acts["plan-actual"] = () => { delete app.state.settings.plannedIncome[app.month]; app.state.settings.plannedIncomeDefault = null; commit(); };
acts["copy-prev-month"] = () => {
  const s = app.state, prev = shiftMonthKey(app.month, -1), snap = snapshot();
  for (const c of s.categories.filter((x) => !x.parentId && x.type === "expense")) {
    const v = M.budgetFor(s.budgets, c.id, prev);
    if (v || s.budgets[c.id]) {
      const b = (s.budgets[c.id] = s.budgets[c.id] || { amount: 0, rollover: "none", months: {} });
      b.months = b.months || {};
      b.months[app.month] = v;
    }
  }
  commit();
  toast(`Copied ${monthLabel(prev, true)} budgets into ${monthLabel(app.month, true)}.`, { label: "Undo", onAction: () => restore(snap) });
};
acts["reset-month"] = () => {
  const snap = snapshot();
  for (const b of Object.values(app.state.budgets)) if (b.months) delete b.months[app.month];
  delete app.state.settings.plannedIncome[app.month];
  commit();
  toast("Month reset to your default budget.", { label: "Undo", onAction: () => restore(snap) });
};

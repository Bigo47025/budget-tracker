import { app, fmt, commit, newId, snapshot, restore } from "./core.js";
import { acts, forms, esc, openModal, closeModal, toast, $, val } from "./ui.js";
import * as M from "./money.js";
import { dayLabel } from "./dates.js";
import { bar, kpi } from "./view-dashboard.js";

export function renderGoals() {
  const s = app.state, { today } = app;
  const sts = s.goals.map((g) => ({ g, st: M.goalStatus(g, today) }));
  const saved = s.goals.reduce((t, g) => t + (g.saved || 0), 0), target = s.goals.reduce((t, g) => t + g.target, 0);
  const need = sts.reduce((t, x) => t + x.st.requiredMonthly, 0);
  return `
  <div class="row between wrap gap"><h2>Savings goals</h2><button class="btn primary" data-act="goal-new">+ New goal</button></div>
  ${s.goals.length ? `<div class="kpis three">${kpi("Saved so far", fmt(saved), `of ${fmt(target)} in goals`, "good")}${kpi("Needed each month", fmt(need), "to hit every target date", "")}${kpi("Goals done", `${sts.filter((x) => x.st.done).length} / ${s.goals.length}`, "", "")}</div>` : ""}
  <div class="goal-grid">${sts.map(({ g, st }) => goalCard(g, st)).join("") || `<section class="card"><p class="empty">No goals yet. Add one (emergency fund, trip, new laptop) with a target and a date, and you will see exactly what to put away each month.</p></section>`}</div>`;
}

function goalCard(g, st) {
  const badge = st.done ? `<span class="chip good">Reached 🎉</span>` : st.overdue ? `<span class="chip bad">Past due</span>` : st.onTrack === true ? `<span class="chip good">On track</span>` : st.onTrack === false ? `<span class="chip warn">Behind plan</span>` : "";
  return `<section class="card goal">
    <div class="row between"><h3>${esc(g.name)}</h3>${badge}</div>
    <div class="goal-nums"><b>${fmt(g.saved || 0)}</b><span class="muted"> of ${fmt(g.target)} · ${Math.round(st.pct * 100)}%</span></div>
    ${bar(st.pct, st.done ? "ok" : "accent")}
    <dl class="facts">
      <div><dt>Left to save</dt><dd>${fmt(st.remaining)}</dd></div>
      ${g.date ? `<div><dt>Target date</dt><dd>${esc(dayLabel(g.date))}</dd></div>` : ""}
      ${!st.done && g.date ? `<div><dt>Required per month</dt><dd><b>${fmt(st.requiredMonthly)}</b> <small class="muted">(${st.monthsLeft} mo left)</small></dd></div>` : ""}
      ${g.monthly > 0 && !st.done ? `<div><dt>At ${fmt(g.monthly)}/mo</dt><dd>${st.projected ? esc(dayLabel(st.projected)) : "–"}</dd></div>` : ""}
    </dl>
    ${g.notes ? `<p class="muted small">${esc(g.notes)}</p>` : ""}
    <div class="row gap wrap"><button class="btn small primary" data-act="goal-add" data-id="${esc(g.id)}">+ Add money</button><button class="btn small" data-act="goal-edit" data-id="${esc(g.id)}">Edit</button></div>
  </section>`;
}

acts["goal-new"] = () => goalForm(null);
acts["goal-edit"] = (el) => goalForm(el.dataset.id);
function goalForm(id) {
  const g = id ? app.state.goals.find((x) => x.id === id) : null;
  openModal(g ? "Edit goal" : "New savings goal", `
  <form data-submit="goal"><input type="hidden" name="id" value="${esc(id || "")}">
    <div class="form-grid">
      <label class="wide2">Goal name<input name="name" required value="${esc(g ? g.name : "")}" placeholder="Emergency fund"></label>
      <label>Target amount<input name="target" required inputmode="decimal" value="${g ? (g.target / 100).toFixed(2) : ""}" placeholder="0.00"></label>
      <label>Saved already<input name="saved" inputmode="decimal" value="${g ? ((g.saved || 0) / 100).toFixed(2) : "0.00"}"></label>
      <label>Target date<input type="date" name="date" value="${esc(g ? g.date || "" : "")}"></label>
      <label>Planned monthly amount <small class="muted">optional</small><input name="monthly" inputmode="decimal" value="${g && g.monthly ? (g.monthly / 100).toFixed(2) : ""}" placeholder="0.00"></label>
      <label class="wide2">Notes<input name="notes" value="${esc(g ? g.notes || "" : "")}"></label>
    </div>
    <p class="form-error" role="alert" hidden></p>
    <div class="row between modal-actions">${g ? `<button type="button" class="btn danger" data-act="goal-delete" data-id="${esc(id)}">Delete</button>` : "<span></span>"}<div class="row gap"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Save goal</button></div></div>
  </form>`);
}
forms.goal = (form) => {
  const err = (m) => { const e = $(".form-error", form); e.textContent = m; e.hidden = false; };
  const target = M.parseAmount(val(form, "target"));
  if (!target || target <= 0) return err("Enter a target amount.");
  const id = val(form, "id");
  const old = id ? app.state.goals.find((x) => x.id === id) : null;
  const goal = { ...(old || {}), id: id || newId(), name: val(form, "name").trim(), target, saved: Math.max(0, M.parseAmount(val(form, "saved")) || 0), date: val(form, "date") || null, monthly: Math.max(0, M.parseAmount(val(form, "monthly")) || 0), notes: val(form, "notes").trim(), contribs: old ? old.contribs || [] : [] };
  if (old) app.state.goals = app.state.goals.map((x) => (x.id === id ? goal : x)); else app.state.goals.push(goal);
  closeModal(); toast("Goal saved."); commit();
};
acts["goal-delete"] = (el) => {
  const snap = snapshot();
  app.state.goals = app.state.goals.filter((g) => g.id !== el.dataset.id);
  closeModal(); commit();
  toast("Goal deleted.", { label: "Undo", onAction: () => restore(snap), ms: 8000 });
};
acts["goal-add"] = (el) => {
  const g = app.state.goals.find((x) => x.id === el.dataset.id);
  openModal(`Add money to “${g.name}”`, `
  <form data-submit="goal-add"><input type="hidden" name="id" value="${esc(g.id)}">
    <div class="form-grid"><label>Amount <small class="muted">use a minus sign to take money out</small><input name="amount" required inputmode="decimal" placeholder="0.00"></label><label>Date<input type="date" name="date" value="${app.today}"></label></div>
    <p class="muted small">This updates the goal’s saved total. It does not move money between accounts; use a transfer for that.</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="row gap modal-actions end"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Add</button></div></form>`);
};
forms["goal-add"] = (form) => {
  const a = M.parseAmount(val(form, "amount"));
  if (!a) { const e = $(".form-error", form); e.textContent = "Enter an amount."; e.hidden = false; return; }
  const g = app.state.goals.find((x) => x.id === val(form, "id"));
  g.saved = Math.max(0, (g.saved || 0) + a);
  g.contribs = [...(g.contribs || []), { id: newId(), date: val(form, "date"), amount: a }];
  closeModal(); toast(a > 0 ? `Added ${fmt(a)} to ${g.name}.` : `Removed ${fmt(-a)} from ${g.name}.`); commit();
};

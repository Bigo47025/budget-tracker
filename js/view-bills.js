import { app, fmt, commit, newId, acct, catOptions, catLabel, parseTags, snapshot, restore, allTags } from "./core.js";
import { acts, forms, changes, esc, openModal, closeModal, toast, $, options, val, checked } from "./ui.js";
import * as M from "./money.js";
import { monthStart, monthEnd, monthLabel, shiftMonthKey, monthKey, parse, weekday, daysInMonth, dayLabel, addDays, toISO } from "./dates.js";
import { upcoming, upcomingList, kpi, rel } from "./view-dashboard.js";
import { FREQ } from "./dates-ui.js";

const cal = { month: null, day: null };

export function renderBills() {
  const s = app.state, { today } = app;
  const key = cal.month || monthKey(today);
  const first = monthStart(key), last = monthEnd(key);
  const items = new Map();
  for (const r of s.recurring) {
    if (r.paused) continue;
    for (const date of M.occurrences(r, first, last)) {
      const posted = s.transactions.some((t) => t.recurringId === r.id && t.occurrence === date);
      const arr = items.get(date) || [];
      arr.push({ rule: r, date, posted, amount: r.toAccountId ? -Math.abs(r.amount) : r.amount, transfer: !!r.toAccountId });
      items.set(date, arr);
    }
  }
  const { y, m } = parse(first);
  const lead = weekday(first), dim = daysInMonth(y, m);
  let cells = "";
  for (let i = 0; i < lead; i++) cells += `<div class="day blank"></div>`;
  for (let d = 1; d <= dim; d++) {
    const iso = toISO(y, m, d), its = items.get(iso) || [];
    const out = its.filter((x) => x.amount < 0 && !x.transfer).reduce((t, x) => t + x.amount, 0);
    cells += `<button class="day${iso === today ? " today" : ""}${cal.day === iso ? " sel" : ""}${its.length ? " has" : ""}" data-act="cal-day" data-date="${iso}" aria-label="${esc(dayLabel(iso))}${its.length ? ", " + its.length + " items" : ""}"><span class="dn">${d}</span>${its.slice(0, 3).map((x) => `<i class="dot ${x.amount > 0 ? "in" : x.transfer ? "xf" : "out"}${x.posted ? " done" : ""}" title="${esc(x.rule.name)}"></i>`).join("")}${out ? `<small>${fmt(-out)}</small>` : ""}</button>`;
  }
  const dayItems = cal.day ? items.get(cal.day) || [] : [];
  const monthBills = [...items.values()].flat().filter((x) => x.amount < 0 && !x.transfer).reduce((t, x) => t + -x.amount, 0);
  const monthIn = [...items.values()].flat().filter((x) => x.amount > 0).reduce((t, x) => t + x.amount, 0);
  const nextWeek = upcoming(7).filter((x) => x.amount < 0 && !x.transfer).reduce((t, x) => t + -x.amount, 0);

  return `
  <div class="row between wrap gap"><h2>Bills &amp; paychecks</h2><button class="btn primary" data-act="rule-new">+ Add recurring item</button></div>
  <div class="kpis three">
    ${kpi("Bills this month", fmt(monthBills), monthLabel(key, true), "")}
    ${kpi("Expected income", fmt(monthIn), "from recurring paychecks", "good")}
    ${kpi("Due in next 7 days", fmt(nextWeek), `${upcoming(7).filter((x) => x.amount < 0 && !x.transfer).length} bills`, nextWeek > 0 ? "warnk" : "")}
  </div>
  <div class="grid2 bills-grid">
    <section class="card">
      <div class="row between"><button class="btn small" data-act="cal-prev" aria-label="Previous month">◀</button><h3>${monthLabel(key, true)}</h3><button class="btn small" data-act="cal-next" aria-label="Next month">▶</button></div>
      <div class="cal-head">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => `<span>${d}</span>`).join("")}</div>
      <div class="cal">${cells}</div>
      <div class="keys"><span class="key"><i class="dot out"></i>Bill</span><span class="key"><i class="dot in"></i>Income</span><span class="key"><i class="dot xf"></i>Transfer</span><span class="key"><i class="dot out done"></i>Posted</span></div>
      ${cal.day ? `<div class="day-detail"><h4>${esc(dayLabel(cal.day))}</h4>${dayItems.length ? dayItems.map((x) => `<div class="row between"><span>${esc(x.rule.name)} ${x.posted ? `<span class="chip">posted</span>` : ""}</span><span class="${x.amount < 0 ? "neg" : "pos"}">${fmt(x.amount)}</span>${!x.posted ? `<button class="btn small" data-act="rule-post" data-rule="${esc(x.rule.id)}" data-date="${x.date}">Post now</button>` : ""}</div>`).join("") : `<p class="muted">Nothing scheduled.</p>`}</div>` : `<p class="muted small">Tap a day to see what is due.</p>`}
    </section>
    <section class="card"><h3>Coming up (next 45 days)</h3>${upcomingList(upcoming(45).slice(0, 12))}</section>
  </div>
  <section class="card"><h3>Recurring items</h3>${rulesTable()}</section>`;
}

function rulesTable() {
  const s = app.state;
  if (!s.recurring.length) return `<p class="empty">No recurring items yet. Add your rent, subscriptions and paychecks once and they post themselves.</p>`;
  return `<div class="tablewrap"><table class="rules"><thead><tr><th>Name</th><th>Amount</th><th>Repeats</th><th>Account</th><th>Next</th><th></th></tr></thead><tbody>${s.recurring.map((r) => {
    const next = M.nextOccurrence(r, app.today);
    return `<tr class="${r.paused ? "paused" : ""}"><td><b>${esc(r.name)}</b><small>${r.toAccountId ? "Transfer" : esc(catLabel(r.categoryId))}${r.auto === false ? " · manual posting" : ""}${r.paused ? " · paused" : ""}</small></td><td class="${r.amount < 0 ? "neg" : "pos"}">${fmt(r.amount)}</td><td>${esc(FREQ[r.frequency])}</td><td>${esc((acct(r.accountId) || {}).name || "?")}${r.toAccountId ? ` → ${esc((acct(r.toAccountId) || {}).name || "?")}` : ""}</td><td>${next ? esc(dayLabel(next).replace(/, \d{4}/, "")) + `<small>${esc(rel(next))}</small>` : "–"}</td>
      <td class="r"><button class="btn small" data-act="rule-edit" data-id="${esc(r.id)}">Edit</button> <button class="btn small" data-act="rule-pause" data-id="${esc(r.id)}">${r.paused ? "Resume" : "Pause"}</button></td></tr>`;
  }).join("")}</tbody></table></div>`;
}

acts["cal-prev"] = () => { cal.month = shiftMonthKey(cal.month || monthKey(app.today), -1); cal.day = null; app.render(); };
acts["cal-next"] = () => { cal.month = shiftMonthKey(cal.month || monthKey(app.today), 1); cal.day = null; app.render(); };
acts["cal-day"] = (el) => { cal.day = cal.day === el.dataset.date ? null : el.dataset.date; app.render(); };
acts["rule-post"] = (el) => {
  const r = app.state.recurring.find((x) => x.id === el.dataset.rule);
  if (!r) return;
  app.state.transactions.push(...M.buildOccurrence(r, el.dataset.date, newId));
  toast(`${r.name} posted for ${dayLabel(el.dataset.date)}.`);
  commit();
};
acts["rule-pause"] = (el) => { const r = app.state.recurring.find((x) => x.id === el.dataset.id); r.paused = !r.paused; commit(); };
acts["rule-new"] = () => openRule(null);
acts["rule-edit"] = (el) => openRule(el.dataset.id);

function openRule(id) {
  const s = app.state;
  if (!s.accounts.length) { toast("Add an account first."); return; }
  const r = id ? s.recurring.find((x) => x.id === id) : null;
  const kind = r ? (r.toAccountId ? "transfer" : r.amount >= 0 ? "income" : "expense") : "expense";
  const acctSel = (name, sel) => `<select name="${name}">${s.accounts.map((a) => `<option value="${esc(a.id)}"${a.id === sel ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select>`;
  openModal(r ? "Edit recurring item" : "New recurring item", `
  <form data-submit="rule" data-type="${kind}">
    <input type="hidden" name="id" value="${esc(id || "")}">
    <div class="seg full" role="group">${[["expense", "Bill / expense"], ["income", "Income"], ["transfer", "Transfer"]].map(([k, l]) => `<label class="${kind === k ? "on" : ""}"><input type="radio" name="kind" value="${k}" data-change="rule-kind"${kind === k ? " checked" : ""}> ${l}</label>`).join("")}</div>
    <div class="form-grid">
      <label>Name<input name="name" required value="${esc(r ? r.name : "")}" placeholder="Rent, paycheck, streaming…"></label>
      <label>Amount<input name="amount" required inputmode="decimal" value="${r ? (Math.abs(r.amount) / 100).toFixed(2) : ""}" placeholder="0.00"></label>
      <label><span data-from-label>${kind === "transfer" ? "From account" : "Account"}</span>${acctSel("accountId", r ? r.accountId : s.accounts[0].id)}</label>
      <label class="only-transfer">To account${acctSel("toAccountId", r && r.toAccountId ? r.toAccountId : (s.accounts[1] || s.accounts[0]).id)}</label>
      <label class="not-transfer">Category<select name="categoryId">${catOptions(r ? r.categoryId : "", { type: kind === "income" ? "income" : "expense" })}</select></label>
      <label>Repeats<select name="frequency">${options(Object.entries(FREQ), r ? r.frequency : "monthly")}</select></label>
      <label>First due date<input type="date" name="startDate" required value="${esc(r ? r.startDate : app.today)}"></label>
      <label>Ends (optional)<input type="date" name="endDate" value="${esc(r && r.endDate ? r.endDate : "")}"></label>
      <label>Tags<input name="tags" value="${esc(r ? (r.tags || []).join(", ") : "")}" list="tag-list2"></label>
      <label>Notes<input name="notes" value="${esc(r ? r.notes || "" : "")}"></label>
    </div>
    <datalist id="tag-list2">${allTags().map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
    <label class="check"><input type="checkbox" name="auto"${!r || r.auto !== false ? " checked" : ""}> Post it automatically on the due date <small class="muted">(otherwise use “Post now”)</small></label>
    <p class="form-error" role="alert" hidden></p>
    <div class="row between modal-actions">${r ? `<button type="button" class="btn danger" data-act="rule-delete" data-id="${esc(id)}">Delete rule</button>` : "<span></span>"}<div class="row gap"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></div>
  </form>`);
}
changes["rule-kind"] = (el) => {
  const form = el.form;
  form.dataset.type = el.value;
  $(".seg", form).querySelectorAll("label").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked));
  form.elements.categoryId.innerHTML = catOptions(form.elements.categoryId.value, { type: el.value === "income" ? "income" : "expense" });
  $("[data-from-label]", form).textContent = el.value === "transfer" ? "From account" : "Account";
};
forms.rule = (form) => {
  const s = app.state, err = (m) => { const e = $(".form-error", form); e.textContent = m; e.hidden = false; };
  const kind = val(form, "kind");
  const amt = M.parseAmount(val(form, "amount"));
  if (!amt || amt <= 0) return err("Enter an amount greater than zero.");
  const toAccountId = kind === "transfer" ? val(form, "toAccountId") : null;
  if (kind === "transfer" && toAccountId === val(form, "accountId")) return err("Pick two different accounts.");
  const end = val(form, "endDate") || null;
  if (end && end < val(form, "startDate")) return err("The end date is before the first due date.");
  const id = val(form, "id");
  const old = id ? s.recurring.find((r) => r.id === id) : null;
  const rule = {
    id: id || newId(), name: val(form, "name").trim(), amount: kind === "income" ? amt : -amt, accountId: val(form, "accountId"), toAccountId,
    categoryId: kind === "transfer" ? null : val(form, "categoryId") || null, frequency: val(form, "frequency"), startDate: val(form, "startDate"), endDate: end,
    auto: checked(form, "auto"), tags: parseTags(val(form, "tags")), notes: val(form, "notes").trim(), paused: old ? old.paused : false,
    generatedThrough: old ? old.generatedThrough : undefined
  };
  if (old) s.recurring = s.recurring.map((r) => (r.id === id ? rule : r)); else s.recurring.push(rule);
  closeModal();
  toast("Recurring item saved.");
  commit();
};
acts["rule-delete"] = (el) => {
  const snap = snapshot();
  const s = app.state;
  s.recurring = s.recurring.filter((r) => r.id !== el.dataset.id);
  for (const t of s.transactions) if (t.recurringId === el.dataset.id) { delete t.recurringId; delete t.occurrence; }
  closeModal();
  commit();
  toast("Rule deleted. Past transactions were kept.", { label: "Undo", onAction: () => restore(snap), ms: 8000 });
};

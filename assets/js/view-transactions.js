import { app, fmt, commit, newId, acct, catLabel, catOptions, cats, allTags, allPayees, parseTags, snapshot, restore, sortTxns, catMap } from "./core.js";
import { acts, forms, changes, inputs, esc, openModal, closeModal, toast, $, $$, options, val, checked, download } from "./ui.js";
import * as M from "./money.js";
import { toCSV } from "./csv.js";
import { dayLabel, FREQ } from "./dates-ui.js";

export function filterTxns(txns, f) {
  const q = f.q.trim().toLowerCase();
  const min = f.min !== "" ? M.parseAmount(f.min) : null, max = f.max !== "" ? M.parseAmount(f.max) : null;
  const idx = catMap();
  return txns.filter((t) => {
    if (f.account && t.accountId !== f.account) return false;
    if (f.type === "transfer" && !t.transferId) return false;
    if (f.type === "income" && (t.transferId || t.amount <= 0)) return false;
    if (f.type === "expense" && (t.transferId || t.amount >= 0)) return false;
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (f.uncleared && t.cleared) return false;
    if (f.tag && !(t.tags || []).includes(f.tag)) return false;
    if (f.category) {
      const ok = M.lines(t).some((l) => l.categoryId && (l.categoryId === f.category || M.topId(idx, l.categoryId) === f.category)) ||
        (f.category === "__none" && M.lines(t).some((l) => !l.categoryId) && !t.transferId);
      if (!ok) return false;
    }
    const abs = Math.abs(t.amount);
    if (min !== null && abs < Math.abs(min)) return false;
    if (max !== null && abs > Math.abs(max)) return false;
    if (q) {
      const hay = [t.payee, t.notes, (t.tags || []).join(" "), M.lines(t).map((l) => catLabel(l.categoryId) + " " + (l.note || "")).join(" "), (acct(t.accountId) || {}).name, String(Math.abs(t.amount) / 100)].join(" ").toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

export function renderTransactions() {
  const s = app.state, f = app.filters;
  const accOpts = options(s.accounts.map((a) => [a.id, a.name]), f.account, { empty: "All accounts" });
  const catOpts = `<option value="">All categories</option><option value="__none"${f.category === "__none" ? " selected" : ""}>Uncategorized</option>` + catOptions(f.category, { none: null });
  const tagOpts = options(allTags().map((t) => [t, "#" + t]), f.tag, { empty: "Any tag" });
  const anyFilter = Object.entries(f).some(([k, v]) => v && v !== false);
  return `
  <div class="row between wrap gap">
    <h2>Transactions</h2>
    <div class="row gap wrap">
      <button class="btn primary" data-act="txn-new">+ Add transaction</button>
      <button class="btn" data-act="import-csv">Import CSV</button>
      <button class="btn" data-act="export-txn-csv">Export CSV</button>
    </div>
  </div>
  <section class="card filters">
    <div class="filter-grid">
      <label class="wide2">Search<input type="search" id="f-q" data-input="filter" name="q" value="${esc(f.q)}" placeholder="Payee, note, tag, category, amount…" autocomplete="off"></label>
    </div>
    <details class="more-filters" ${matchMedia("(min-width: 641px)").matches || [f.account, f.category, f.tag, f.type, f.from, f.to, f.min, f.max, f.uncleared].some(Boolean) ? "open" : ""}><summary>More filters</summary>
    <div class="filter-grid">
      <label>Account<select data-change="filter" name="account">${accOpts}</select></label>
      <label>Category<select data-change="filter" name="category">${catOpts}</select></label>
      <label>Tag<select data-change="filter" name="tag">${tagOpts}</select></label>
      <label>Type<select data-change="filter" name="type">${options([["income", "Income"], ["expense", "Expenses"], ["transfer", "Transfers"]], f.type, { empty: "All types" })}</select></label>
      <label>From<input type="date" data-change="filter" name="from" value="${esc(f.from)}"></label>
      <label>To<input type="date" data-change="filter" name="to" value="${esc(f.to)}"></label>
      <label>Min amount<input type="text" inputmode="decimal" data-input="filter" name="min" value="${esc(f.min)}" placeholder="0.00"></label>
      <label>Max amount<input type="text" inputmode="decimal" data-input="filter" name="max" value="${esc(f.max)}" placeholder="any"></label>
      <label class="check"><input type="checkbox" data-change="filter" name="uncleared"${f.uncleared ? " checked" : ""}> Not cleared only</label>
    </div></details>
    <div class="filter-grid">
      <button class="btn small" data-act="filter-clear" id="f-clear" ${anyFilter ? "" : "hidden"}>Clear filters</button>
    </div>
  </section>
  <section id="txn-results">${txnResults()}</section>`;
}

export function txnResults() {
  const s = app.state;
  const rows = filterTxns(s.transactions, app.filters).sort(sortTxns);
  if (!s.transactions.length) return `<div class="card"><p class="empty">No transactions yet. Add one, import a bank CSV, or load the sample data from Settings.</p></div>`;
  const shown = rows.slice(0, app.limit);
  let inc = 0, out = 0;
  for (const t of rows) { if (t.transferId) continue; if (t.amount > 0) inc += t.amount; else out += -t.amount; }
  const body = shown.map(row).join("");
  return `<p class="summary"><b>${rows.length}</b> transaction${rows.length === 1 ? "" : "s"} · in <span class="pos">${fmt(inc)}</span> · out <span class="neg">${fmt(out)}</span> · net <b>${fmt(inc - out)}</b></p>
  <div class="card flush"><table class="txns"><thead><tr><th>Date</th><th>Payee</th><th>Category</th><th>Account</th><th class="r">Amount</th></tr></thead><tbody>${body || `<tr><td colspan="5" class="empty">No matches. Try clearing a filter.</td></tr>`}</tbody></table></div>
  ${rows.length > shown.length ? `<p class="center"><button class="btn" data-act="more-txns">Show more (${rows.length - shown.length} left)</button></p>` : ""}`;
}

function row(t) {
  const a = acct(t.accountId);
  const other = t.transferId ? acct(t.transferAccountId) : null;
  const lns = M.lines(t);
  const catText = t.transferId ? `<span class="chip">Transfer</span>` : t.splits && t.splits.length ? `<span class="chip">Split · ${t.splits.length}</span>` : `<span class="cat">${esc(catLabel(t.categoryId))}</span>`;
  const payee = t.transferId ? `${t.amount < 0 ? "Transfer to" : "Transfer from"} ${esc(other ? other.name : "account")}` : esc(t.payee || "(no payee)");
  const tags = (t.tags || []).map((g) => `<span class="tag">#${esc(g)}</span>`).join("");
  void lns;
  return `<tr data-act="txn-edit" data-id="${esc(t.id)}" tabindex="0" class="${t.cleared ? "" : "pending"}">
    <td class="date">${esc(dayLabel(t.date).replace(/, \d{4}/, (m) => (t.date.slice(0, 4) === app.today.slice(0, 4) ? "" : m)))}</td>
    <td class="payee"><span>${payee}</span>${t.recurringId ? ` <span class="chip alt" title="From a recurring rule">↻</span>` : ""}${t.notes ? `<small>${esc(t.notes)}</small>` : ""}${tags ? `<small>${tags}</small>` : ""}</td>
    <td class="cell-cat">${catText}</td>
    <td class="acct">${esc(a ? a.name : "?")}</td>
    <td class="r amt ${t.transferId ? "xfer" : t.amount < 0 ? "neg" : "pos"}">${fmt(t.amount)}</td></tr>`;
}

export function refreshTxnList() { const el = $("#txn-results"); if (el) el.innerHTML = txnResults(); }

inputs.filter = (el) => {
  app.filters[el.name] = el.value;
  app.limit = 100;
  refreshTxnList();
  const clear = $("#f-clear");
  if (clear) clear.hidden = !Object.values(app.filters).some((v) => v);
};
changes.filter = (el) => {
  app.filters[el.name] = el.type === "checkbox" ? el.checked : el.value;
  app.limit = 100;
  app.render();
};
acts["filter-clear"] = () => { app.filters = { q: "", account: "", category: "", tag: "", type: "", from: "", to: "", min: "", max: "", uncleared: false }; app.render(); };
acts["more-txns"] = () => { app.limit += 200; refreshTxnList(); };

/* ------------------------------------------------------------------ add / edit */

function accountSelect(name, selected, exclude) {
  return `<select name="${name}" required>${app.state.accounts.filter((a) => !a.closed || a.id === selected).filter((a) => a.id !== exclude).map((a) => `<option value="${esc(a.id)}"${a.id === selected ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select>`;
}

function splitRow(type, ln = {}) {
  return `<div class="split-row"><select name="s_cat">${catOptions(ln.categoryId || "", { type })}</select>
    <input name="s_amt" type="text" inputmode="decimal" placeholder="0.00" value="${ln.amount !== undefined ? (Math.abs(ln.amount) / 100).toFixed(2) : ""}" aria-label="Split amount">
    <input name="s_note" type="text" placeholder="Note" value="${esc(ln.note || "")}" aria-label="Split note">
    <button type="button" class="icon" data-act="split-remove" aria-label="Remove line">×</button></div>`;
}

export function openTxnForm(id, preset = {}) {
  const s = app.state;
  if (!s.accounts.length) { toast("Add an account first."); return acts["account-new"] && acts["account-new"](); }
  const t = id ? s.transactions.find((x) => x.id === id) : null;
  const partner = t && t.transferId ? s.transactions.find((x) => x.transferId === t.transferId && x.id !== t.id) : null;
  let type = t ? (t.transferId ? "transfer" : t.amount >= 0 ? "income" : "expense") : preset.type || "expense";
  // For a transfer always edit from the "money out" side
  let base = t, from = t && t.accountId, to = t && t.transferAccountId;
  if (t && t.transferId && t.amount > 0 && partner) { base = partner; from = partner.accountId; to = partner.transferAccountId; }
  const amount = base ? Math.abs(base.amount) : 0;
  const defAcct = (base && base.accountId) || preset.accountId || (app.filters.account) || s.accounts.find((a) => !a.closed).id;
  const tagList = (base && base.tags ? base.tags : []).join(", ");
  const splits = base && base.splits ? base.splits : [];
  const payees = [...allPayees().keys()].slice(0, 300);
  openModal(t ? "Edit transaction" : "Add transaction", `
  <form data-submit="txn" data-type="${type}" autocomplete="off">
    <input type="hidden" name="id" value="${esc(t ? t.id : "")}">
    <div class="seg full" role="group" aria-label="Type">
      ${["expense", "income", "transfer"].map((x) => `<label class="${type === x ? "on" : ""}"><input type="radio" name="type" value="${x}" data-change="txn-type"${type === x ? " checked" : ""}> ${x[0].toUpperCase() + x.slice(1)}</label>`).join("")}
    </div>
    <div class="form-grid">
      <label>Date<input type="date" name="date" required value="${esc(base ? base.date : preset.date || app.today)}"></label>
      <label>Amount<input type="text" name="amount" inputmode="decimal" required placeholder="0.00" value="${amount ? (amount / 100).toFixed(2) : ""}"></label>
      <label><span data-from-label>${type === "transfer" ? "From account" : "Account"}</span>${accountSelect("accountId", from || defAcct)}</label>
      <label class="only-transfer">To account${accountSelect("toAccountId", to || (s.accounts.find((a) => a.id !== (from || defAcct)) || {}).id || "")}</label>
      <label class="not-transfer">Payee<input type="text" name="payee" list="payee-list" value="${esc(base && !base.transferId ? base.payee : preset.payee || "")}" data-change="txn-payee" placeholder="Who was it?"></label>
      <label class="not-transfer cat-field">Category<select name="categoryId" ${splits.length ? "disabled" : ""}>${catOptions(base ? base.categoryId : preset.categoryId || "", { type: type === "income" ? "income" : "expense" })}</select></label>
      <label>Tags <small class="muted">comma separated</small><input type="text" name="tags" list="tag-list" value="${esc(tagList)}" placeholder="trip, tax, reimbursable"></label>
      <label>Notes<input type="text" name="notes" value="${esc(base ? base.notes || "" : "")}" placeholder="Optional"></label>
    </div>
    <datalist id="payee-list">${payees.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>
    <datalist id="tag-list">${allTags().map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
    <label class="check not-transfer"><input type="checkbox" name="split" data-change="split-toggle"${splits.length ? " checked" : ""}> Split across categories</label>
    <div class="split-box not-transfer" ${splits.length ? "" : "hidden"}>
      <div id="split-rows">${(splits.length ? splits : [{}, {}]).map((l) => splitRow(type === "income" ? "income" : "expense", l)).join("")}</div>
      <div class="row gap wrap"><button type="button" class="btn small" data-act="split-add">+ Add line</button><button type="button" class="btn small" data-act="split-even">Split evenly</button><span class="split-left" id="split-left"></span></div>
    </div>
    <label class="check"><input type="checkbox" name="cleared"${!base || base.cleared ? " checked" : ""}> Cleared (it has posted at my bank)</label>
    ${t ? "" : `<div class="repeat"><label class="check"><input type="checkbox" name="repeat" data-change="repeat-toggle"> Repeat this (bill, paycheck, subscription)</label>
      <div class="repeat-opts" hidden><label>How often<select name="frequency">${Object.entries(FREQ).map(([k, v]) => `<option value="${k}"${k === "monthly" ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      <label>Stop after (optional)<input type="date" name="endDate"></label></div></div>`}
    <p class="form-error" role="alert" hidden></p>
    <div class="row between modal-actions">
      ${t ? `<button type="button" class="btn danger" data-act="txn-delete" data-id="${esc(t.id)}">Delete</button>` : "<span></span>"}
      <div class="row gap"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${t ? "Save changes" : "Add"}</button></div>
    </div>
  </form>`);
  const form = $("#modal form");
  updateSplitLeft(form);
}

acts["txn-new"] = () => openTxnForm(null);
acts["txn-edit"] = (el) => openTxnForm(el.dataset.id);
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("tr[data-act=txn-edit]")) { e.preventDefault(); openTxnForm(e.target.dataset.id); } });
acts["close"] = () => closeModal();

changes["txn-type"] = (el) => {
  const form = el.form, type = el.value;
  form.dataset.type = type;
  $$(".seg label", form).forEach((l) => l.classList.toggle("on", $("input", l).checked));
  const sel = form.elements.categoryId;
  const keep = sel.value;
  const ct = type === "income" ? "income" : "expense";
  sel.innerHTML = catOptions(keep, { type: ct });
  $$("#split-rows select[name=s_cat]", form).forEach((s) => { const v = s.value; s.innerHTML = catOptions(v, { type: ct }); });
  $("[data-from-label]", form).textContent = type === "transfer" ? "From account" : "Account";
  form.elements.payee.required = false;
};
changes["txn-payee"] = (el) => {
  const form = el.form;
  const known = allPayees().get(el.value);
  if (known && known.categoryId && !form.elements.categoryId.value && !form.elements.split.checked) {
    form.elements.categoryId.value = known.categoryId;
    if (!form.elements.tags.value && known.tags && known.tags.length) form.elements.tags.value = known.tags.join(", ");
  }
};
changes["split-toggle"] = (el) => {
  const form = el.form, on = el.checked;
  $(".split-box", form).hidden = !on;
  form.elements.categoryId.disabled = on;
  updateSplitLeft(form);
};
changes["repeat-toggle"] = (el) => { $(".repeat-opts", el.form).hidden = !el.checked; };
inputs["split-amt"] = (el) => updateSplitLeft(el.form);

document.addEventListener("input", (e) => { if (e.target.closest && e.target.closest(".split-box") && e.target.form) updateSplitLeft(e.target.form); if (e.target.name === "amount" && e.target.form && e.target.form.dataset.submit === "txn") updateSplitLeft(e.target.form); });

function splitSum(form) {
  let sum = 0;
  for (const r of $$(".split-row", form)) {
    const a = M.parseAmount(r.querySelector("[name=s_amt]").value);
    if (a !== null) sum += Math.abs(a);
  }
  return sum;
}
function updateSplitLeft(form) {
  const el = $("#split-left", form);
  if (!el || !form.elements.split || !form.elements.split.checked) return;
  const total = Math.abs(M.parseAmount(form.elements.amount.value) || 0);
  const left = total - splitSum(form);
  el.className = "split-left " + (left === 0 ? "ok" : "bad");
  el.textContent = left === 0 ? "Balanced ✓" : left > 0 ? `${fmt(left)} left to assign` : `${fmt(-left)} too much`;
}
acts["split-add"] = (el) => {
  const form = el.closest("form");
  const type = form.dataset.type === "income" ? "income" : "expense";
  $("#split-rows", form).insertAdjacentHTML("beforeend", splitRow(type));
  updateSplitLeft(form);
};
acts["split-remove"] = (el) => { const form = el.closest("form"); if ($$(".split-row", form).length > 2) { el.closest(".split-row").remove(); updateSplitLeft(form); } };
acts["split-even"] = (el) => {
  const form = el.closest("form");
  const total = Math.abs(M.parseAmount(form.elements.amount.value) || 0);
  const rows = $$(".split-row", form);
  M.splitEven(total, rows.length).forEach((c, i) => { rows[i].querySelector("[name=s_amt]").value = (c / 100).toFixed(2); });
  updateSplitLeft(form);
};

function showError(form, msg) { const e = $(".form-error", form); e.textContent = msg; e.hidden = false; }

forms.txn = (form) => {
  const s = app.state;
  const type = val(form, "type");
  const total = M.parseAmount(val(form, "amount"));
  if (total === null || total <= 0) return showError(form, "Enter an amount greater than zero.");
  const date = val(form, "date");
  if (!date) return showError(form, "Pick a date.");
  const id = val(form, "id");
  const tags = parseTags(val(form, "tags"));
  const notes = val(form, "notes").trim();
  const cleared = checked(form, "cleared");
  const accountId = val(form, "accountId");
  const existing = id ? s.transactions.find((t) => t.id === id) : null;

  if (type === "transfer") {
    const toAccountId = val(form, "toAccountId");
    if (!toAccountId || toAccountId === accountId) return showError(form, "Pick two different accounts for a transfer.");
    let pair = existing && existing.transferId ? existing.transferId : newId();
    if (existing && !existing.transferId) { s.transactions = s.transactions.filter((t) => t.id !== id); }
    if (existing && existing.transferId) s.transactions = s.transactions.filter((t) => t.transferId !== pair);
    const rid = existing ? existing.recurringId : undefined;
    const common = { date, tags, notes, cleared, payee: "Transfer", transferId: pair, categoryId: null, ...(rid ? { recurringId: rid, occurrence: existing.occurrence } : {}) };
    const out = { id: newId(), ...common, accountId, amount: -total, transferAccountId: toAccountId };
    const inn = { id: newId(), ...common, accountId: toAccountId, amount: total, transferAccountId: accountId };
    s.transactions.push(out, inn);
    maybeRepeat(form, existing, { accountId, toAccountId, amount: -total, name: "Transfer", date, tags, notes }, [out, inn]);
  } else {
    const sign = type === "income" ? 1 : -1;
    const payee = val(form, "payee").trim();
    let splits = null, categoryId = val(form, "categoryId") || null;
    if (checked(form, "split")) {
      splits = $$(".split-row", form).map((r) => ({ categoryId: r.querySelector("[name=s_cat]").value || null, amount: sign * Math.abs(M.parseAmount(r.querySelector("[name=s_amt]").value) || 0), note: r.querySelector("[name=s_note]").value.trim() })).filter((x) => x.amount !== 0);
      if (splits.length < 2) return showError(form, "A split needs at least two lines with amounts.");
      const left = M.splitRemainder(sign * total, splits);
      if (left !== 0) return showError(form, `The split lines are off by ${fmt(Math.abs(left))}. Use "Split evenly" or adjust a line.`);
      categoryId = null;
    }
    const txn = { id: existing ? existing.id : newId(), date, accountId, amount: sign * total, payee, categoryId, tags, notes, cleared, ...(splits ? { splits } : {}) };
    if (existing) {
      if (existing.recurringId) { txn.recurringId = existing.recurringId; txn.occurrence = existing.occurrence; }
      if (existing.transferId) { s.transactions = s.transactions.filter((t) => t.transferId !== existing.transferId); s.transactions.push(txn); }
      else s.transactions = s.transactions.map((t) => (t.id === existing.id ? txn : t));
    } else s.transactions.push(txn);
    maybeRepeat(form, existing, { accountId, amount: sign * total, name: payee || "Recurring", categoryId, date, tags, notes }, [txn]);
  }
  closeModal();
  toast(existing ? "Transaction updated." : "Transaction added.");
  commit();
};

function maybeRepeat(form, existing, d, created) {
  if (existing || !checked(form, "repeat")) return;
  const rule = { id: newId(), name: d.name, amount: d.amount, accountId: d.accountId, categoryId: d.categoryId || null, toAccountId: d.toAccountId || null, frequency: val(form, "frequency") || "monthly", startDate: d.date, endDate: val(form, "endDate") || null, auto: true, tags: d.tags, notes: d.notes, generatedThrough: d.date };
  app.state.recurring.push(rule);
  for (const t of created) { t.recurringId = rule.id; t.occurrence = d.date; }
}

acts["txn-delete"] = (el) => {
  const s = app.state;
  const t = s.transactions.find((x) => x.id === el.dataset.id);
  if (!t) return;
  const snap = snapshot();
  s.transactions = s.transactions.filter((x) => (t.transferId ? x.transferId !== t.transferId : x.id !== t.id));
  closeModal();
  commit();
  toast("Transaction deleted.", { label: "Undo", onAction: () => restore(snap), ms: 8000 });
};

/* -------------------------------------------------------------------- export */
export function transactionsCSV(txns) {
  const rows = [["Date", "Account", "Payee", "Category", "Subcategory", "Amount", "Type", "Tags", "Notes", "Cleared", "Split lines"]];
  const idx = catMap();
  for (const t of [...txns].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const c = t.categoryId && idx.get(t.categoryId);
    const parent = c && c.parentId ? idx.get(c.parentId) : null;
    rows.push([t.date, (acct(t.accountId) || {}).name || "", t.transferId ? `Transfer ${t.amount < 0 ? "to" : "from"} ${(acct(t.transferAccountId) || {}).name || ""}` : t.payee,
      parent ? parent.name : c ? c.name : "", parent ? c.name : "", (t.amount / 100).toFixed(2), t.transferId ? "transfer" : t.amount < 0 ? "expense" : "income",
      (t.tags || []).join(" "), t.notes || "", t.cleared ? "yes" : "no",
      t.splits ? t.splits.map((l) => `${catLabel(l.categoryId)}: ${(l.amount / 100).toFixed(2)}`).join(" | ") : ""]);
  }
  return toCSV(rows);
}
acts["export-txn-csv"] = () => {
  const rows = filterTxns(app.state.transactions, app.filters);
  download(`transactions-${app.today}.csv`, transactionsCSV(rows), "text/csv");
  toast(`Exported ${rows.length} transactions.`);
};


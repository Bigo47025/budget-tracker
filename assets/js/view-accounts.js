import { app, fmt, commit, newId, snapshot, restore } from "./core.js";
import { acts, forms, changes, esc, openModal, closeModal, toast, $, val, checked } from "./ui.js";
import * as M from "./money.js";
import { kpi } from "./view-dashboard.js";

export const TYPES = { checking: "Checking", savings: "Savings", credit: "Credit card", cash: "Cash" };

export function renderAccounts() {
  const s = app.state;
  const bal = M.balancesByAccount(s.accounts, s.transactions);
  const nw = M.netWorth(s.accounts, s.transactions);
  const groups = Object.keys(TYPES).map((type) => {
    const list = s.accounts.filter((a) => a.type === type);
    if (!list.length) return "";
    return `<h3 class="group">${TYPES[type]}${type === "credit" ? "s" : " accounts"}</h3><div class="acct-grid">${list.map((a) => {
      const b = bal.get(a.id) || 0;
      return `<section class="card acct ${a.closed ? "closed" : ""}">
        <div class="row between"><h4>${esc(a.name)}</h4><span class="chip">${TYPES[a.type]}${a.closed ? " · closed" : ""}</span></div>
        <div class="acct-bal ${b < 0 ? "neg" : ""}">${fmt(b)}</div>
        ${a.type === "credit" ? `<small class="muted">${b < 0 ? "You owe " + fmt(-b) : "Card is in credit"}${a.apr ? " · " + a.apr + "% APR" : ""}</small>` : `<small class="muted">${s.transactions.filter((t) => t.accountId === a.id).length} transactions</small>`}
        <div class="row gap wrap"><button class="btn small" data-act="acct-txns" data-id="${esc(a.id)}">Transactions</button><button class="btn small" data-act="acct-adjust" data-id="${esc(a.id)}">Adjust balance</button><button class="btn small" data-act="acct-edit" data-id="${esc(a.id)}">Edit</button></div>
      </section>`;
    }).join("")}</div>`;
  }).join("");
  return `
  <div class="row between wrap gap"><h2>Accounts</h2><button class="btn primary" data-act="account-new">+ Add account</button></div>
  ${s.accounts.length ? `<div class="kpis three">${kpi("Net worth", fmt(nw.net), "assets minus debts", nw.net < 0 ? "bad" : "good")}${kpi("Assets", fmt(nw.assets), "checking, savings, cash", "")}${kpi("Debts", fmt(nw.liabilities), "credit cards owed", nw.liabilities ? "warnk" : "")}</div>` : ""}
  ${groups || `<section class="card"><p class="empty">No accounts yet. Add a checking, savings, credit card or cash account to start.</p></section>`}`;
}

acts["account-new"] = () => accountForm(null);
acts["acct-edit"] = (el) => accountForm(el.dataset.id);
acts["acct-txns"] = (el) => { app.filters = { ...app.filters, q: "", category: "", tag: "", type: "", from: "", to: "", min: "", max: "", uncleared: false, account: el.dataset.id }; location.hash = "#/transactions"; };

function accountForm(id) {
  const a = id ? app.state.accounts.find((x) => x.id === id) : null;
  const type = a ? a.type : "checking";
  const opening = a ? a.openingBalance || 0 : 0;
  openModal(a ? "Edit account" : "Add account", `
  <form data-submit="account" data-type="${type}"><input type="hidden" name="id" value="${esc(id || "")}">
    <div class="form-grid">
      <label class="wide2">Account name<input name="name" required value="${esc(a ? a.name : "")}" placeholder="Everyday checking"></label>
      <label>Type<select name="type" data-change="acct-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${k === type ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      <label><span data-bal-label>${type === "credit" ? "Amount you owe today" : "Starting balance"}</span><input name="opening" inputmode="decimal" value="${(Math.abs(opening) / 100).toFixed(2)}"></label>
      <label>Balance as of<input type="date" name="openingDate" value="${esc(a && a.openingDate ? a.openingDate : app.today)}"></label>
      <label class="only-credit">APR %<input name="apr" inputmode="decimal" value="${a && a.apr ? a.apr : ""}" placeholder="22.99"></label>
      <label class="only-credit">Minimum payment<input name="minPayment" inputmode="decimal" value="${a && a.minPayment ? (a.minPayment / 100).toFixed(2) : ""}" placeholder="0.00"></label>
    </div>
    <p class="muted small">Transactions dated after this day are added on top of the starting balance.</p>
    <label class="check"><input type="checkbox" name="closed"${a && a.closed ? " checked" : ""}> Closed (hide from new transactions, keep history)</label>
    <p class="form-error" role="alert" hidden></p>
    <div class="row between modal-actions">${a ? `<button type="button" class="btn danger" data-act="acct-delete" data-id="${esc(id)}">Delete</button>` : "<span></span>"}<div class="row gap"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Save account</button></div></div>
  </form>`);
}
changes["acct-type"] = (el) => { el.form.dataset.type = el.value; $("[data-bal-label]", el.form).textContent = el.value === "credit" ? "Amount you owe today" : "Starting balance"; };
forms.account = (form) => {
  const s = app.state, id = val(form, "id"), old = id ? s.accounts.find((a) => a.id === id) : null;
  const type = val(form, "type");
  let opening = Math.abs(M.parseAmount(val(form, "opening")) || 0);
  if (type === "credit") opening = -opening;
  const acc = { ...(old || {}), id: id || newId(), name: val(form, "name").trim(), type, openingBalance: opening, openingDate: val(form, "openingDate") || app.today, closed: checked(form, "closed") };
  if (type === "credit") { acc.apr = Number(val(form, "apr")) || 0; acc.minPayment = M.parseAmount(val(form, "minPayment")) || 0; }
  if (old) s.accounts = s.accounts.map((a) => (a.id === id ? acc : a)); else s.accounts.push(acc);
  closeModal(); toast(old ? "Account updated." : "Account added."); commit();
};
acts["acct-delete"] = (el) => {
  const s = app.state;
  const n = s.transactions.filter((t) => t.accountId === el.dataset.id).length;
  if (n && !confirm(`This account has ${n} transactions. Deleting it removes them too (transfers lose their other half). Continue?`)) return;
  const snap = snapshot();
  const gone = new Set(s.transactions.filter((t) => t.accountId === el.dataset.id).map((t) => t.transferId).filter(Boolean));
  s.transactions = s.transactions.filter((t) => t.accountId !== el.dataset.id && !gone.has(t.transferId));
  s.accounts = s.accounts.filter((a) => a.id !== el.dataset.id);
  s.recurring = s.recurring.filter((r) => r.accountId !== el.dataset.id && r.toAccountId !== el.dataset.id);
  s.debts = s.debts.filter((d) => d.accountId !== el.dataset.id);
  closeModal(); commit();
  toast("Account deleted.", { label: "Undo", onAction: () => restore(snap), ms: 9000 });
};
acts["acct-adjust"] = (el) => {
  const a = app.state.accounts.find((x) => x.id === el.dataset.id);
  const cur = M.accountBalance(a, app.state.transactions);
  openModal(`Adjust ${a.name}`, `
  <form data-submit="adjust"><input type="hidden" name="id" value="${esc(a.id)}">
    <p>The app thinks this account holds <b>${fmt(cur)}</b>. Enter what your bank shows and a balancing transaction is added for the difference.</p>
    <div class="form-grid"><label>Actual balance<input name="actual" inputmode="decimal" required placeholder="0.00"></label><label>Date<input type="date" name="date" value="${app.today}"></label></div>
    <p class="muted small">${a.type === "credit" ? "For a credit card, enter what you owe as a negative number, like -250.00." : ""}</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="row gap modal-actions end"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Add adjustment</button></div></form>`);
};
forms.adjust = (form) => {
  const a = app.state.accounts.find((x) => x.id === val(form, "id"));
  const actual = M.parseAmount(val(form, "actual"));
  if (actual === null) { const e = $(".form-error", form); e.textContent = "Enter the balance."; e.hidden = false; return; }
  const date = val(form, "date") || app.today;
  const diff = actual - M.accountBalance(a, app.state.transactions, date);
  if (diff === 0) { closeModal(); return toast("Already matches. No adjustment needed."); }
  app.state.transactions.push({ id: newId(), date, accountId: a.id, amount: diff, payee: "Balance adjustment", categoryId: null, tags: ["adjustment"], notes: "Added to match the bank balance", cleared: true });
  closeModal(); toast(`Adjusted by ${fmt(diff, { sign: true })}.`); commit();
};

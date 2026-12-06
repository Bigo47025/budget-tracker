// Shared app state and helpers used by all views.
import { saveState, uid } from "./store.js";
import { formatMoney, generateDue, categoryIndex } from "./money.js";
import { today as todayISO, monthKey } from "./dates.js";
import { esc } from "./charts.js";

export const app = {
  state: null,
  today: todayISO(),
  view: "dashboard",
  month: monthKey(todayISO()),
  forecastDays: 30,
  filters: { q: "", account: "", category: "", tag: "", type: "", from: "", to: "", min: "", max: "", uncleared: false },
  limit: 100,
  render: () => {},
  saveStatus: ""
};

export const fmt = (cents, opts) => formatMoney(cents, app.state.settings.currency, opts);
export const money = (cents) => formatMoney(cents, app.state.settings.currency);

let timer = null;
async function flush() {
  timer = null;
  const ok = await saveState(app.state);
  app.saveStatus = ok ? "Saved on this device" : "Could not save: browser storage is blocked";
  const el = document.getElementById("save-status");
  if (el) el.textContent = app.saveStatus;
}
export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 80);
}
// Write immediately if the tab is being hidden or closed with a save still waiting.
const flushNow = () => { if (timer && app.state) { clearTimeout(timer); flush(); } };
addEventListener("pagehide", flushNow);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushNow(); });
export function commit() { save(); app.render(); }

/** Keep a copy so the next toast can offer Undo. */
app.commit = commit;

export const snapshot = () => structuredClone(app.state);
export function restore(snap) { app.state = snap; commit(); }

export const newId = () => uid();
export const accounts = () => app.state.accounts;
export const acct = (id) => app.state.accounts.find((a) => a.id === id);
export const cats = () => app.state.categories;
export const catMap = () => categoryIndex(app.state.categories);
export function catLabel(id, short = false) {
  const c = app.state.categories.find((x) => x.id === id);
  if (!c) return "Uncategorized";
  const p = c.parentId && app.state.categories.find((x) => x.id === c.parentId);
  return p && !short ? `${p.name} › ${c.name}` : c.name;
}

/** <option> list grouped by parent. type: "expense" | "income" | undefined (both). */
export function catOptions(selected, { type, none = "Uncategorized" } = {}) {
  const all = app.state.categories.filter((c) => !type || c.type === type);
  const tops = all.filter((c) => !c.parentId);
  let out = none !== null ? `<option value="">${esc(none)}</option>` : "";
  const opt = (c, label) => `<option value="${esc(c.id)}"${c.id === selected ? " selected" : ""}>${esc(label)}</option>`;
  for (const t of tops) {
    const subs = all.filter((c) => c.parentId === t.id);
    if (!subs.length) out += opt(t, t.name);
    else out += `<optgroup label="${esc(t.name)}">${opt(t, `${t.name} (general)`)}${subs.map((s) => opt(s, s.name)).join("")}</optgroup>`;
  }
  return out;
}

export function firstMonthKey() {
  let min = app.state.transactions.reduce((m, t) => (t.date < m ? t.date : m), "9999-99-99");
  if (min === "9999-99-99") min = app.today;
  return monthKey(min);
}

/** Post any recurring items that are due. Returns how many transactions were created. */
export function runRecurring() {
  const s = app.state;
  if (!s.recurring.length) return 0;
  const gen = generateDue(s.recurring, s.transactions, app.today, newId);
  const changed = gen.txns.length > 0 || gen.rules.some((r, i) => r.generatedThrough !== s.recurring[i].generatedThrough);
  if (gen.txns.length) s.transactions = [...s.transactions, ...gen.txns];
  s.recurring = gen.rules;
  if (changed) save();
  return gen.txns.length;
}

export const sortTxns = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1);

export function allTags() {
  const s = new Set();
  for (const t of app.state.transactions) for (const g of t.tags || []) s.add(g);
  return [...s].sort();
}
export function allPayees() {
  const m = new Map();
  for (const t of app.state.transactions) if (t.payee && !t.transferId) m.set(t.payee, t);
  return m;
}
export function parseTags(str) {
  return [...new Set(String(str || "").split(/[,#]/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
}
export function debtBalance(d) {
  if (d.accountId) {
    const a = acct(d.accountId);
    if (a) {
      let bal = a.openingBalance || 0;
      for (const t of app.state.transactions) if (t.accountId === a.id) bal += t.amount;
      return Math.max(0, -bal);
    }
  }
  return d.balance || 0;
}
export const effectiveDebts = () => app.state.debts.map((d) => ({ ...d, balance: debtBalance(d) }));

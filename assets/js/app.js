// Entry point: boot, routing, navigation, theme, passcode lock, and the delegated event listeners.
import { app, commit, runRecurring, save } from "./core.js";
import { loadState, checkPasscode, backend } from "./store.js";
import { acts, forms, changes, inputs, $, $$, toast, wireModal, closeModal, openModal, val } from "./ui.js";
import { renderDashboard } from "./view-dashboard.js";
import { renderTransactions, openTxnForm } from "./view-transactions.js";
import { renderBudget } from "./view-budget.js";
import { renderBills } from "./view-bills.js";
import { renderGoals } from "./view-goals.js";
import { renderDebt } from "./view-debt.js";
import { renderReports } from "./view-reports.js";
import { renderAccounts } from "./view-accounts.js";
import { renderSettings } from "./view-settings.js";
import "./view-import.js";

const VIEWS = {
  dashboard: ["Dashboard", renderDashboard], transactions: ["Transactions", renderTransactions], budget: ["Budget", renderBudget],
  bills: ["Bills", renderBills], goals: ["Goals", renderGoals], debt: ["Debt", renderDebt], reports: ["Reports", renderReports],
  accounts: ["Accounts", renderAccounts], settings: ["Settings", renderSettings]
};
let locked = false;
let lastView = null;

function applyTheme() {
  const t = app.state ? app.state.settings.theme : "auto";
  if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t);
  try { localStorage.setItem("bt-theme", t); } catch { /* storage blocked: fine */ }
  const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const m = $('meta[name="theme-color"]'); if (m) m.content = dark ? "#0b1220" : "#f5f7fb";
}

function route() {
  const name = (location.hash.replace(/^#\/?/, "") || "dashboard").split("?")[0];
  app.view = VIEWS[name] ? name : "dashboard";
}

function render() {
  if (!app.state || locked) return;
  runRecurring();
  applyTheme();
  const [title, fn] = VIEWS[app.view];
  const main = $("#view");
  main.innerHTML = fn();
  document.title = `${title} · Budget Tracker`;
  $$("#tabs a").forEach((a) => { const on = a.dataset.view === app.view; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("#lock-btn").hidden = !app.state.lock;
  $("#save-status").textContent = app.saveStatus || `Stored on this device (${backend.name})`;
  if (lastView !== app.view) { window.scrollTo(0, 0); lastView = app.view; const act = $("#tabs a.on"); if (act && act.scrollIntoView) act.scrollIntoView({ block: "nearest", inline: "center" }); }
  document.body.classList.toggle("demo", !!app.state.sample);
  $("#demo-banner").hidden = !app.state.sample;
}
app.render = render;

/* --------------------------------------------------------------------- lock */
function showLock() {
  locked = true;
  document.body.classList.add("locked");
  $("#lock").hidden = false;
  closeModal();
  const inp = $("#lock-pass"); inp.value = ""; setTimeout(() => inp.focus(), 50);
}
function hideLock() { locked = false; document.body.classList.remove("locked"); $("#lock").hidden = true; render(); resetIdle(); }
let idleTimer = null;
function resetIdle() {
  clearTimeout(idleTimer);
  const mins = app.state && app.state.lock ? app.state.settings.autoLock ?? 5 : 0;
  if (mins > 0) idleTimer = setTimeout(showLock, mins * 60000);
}
["pointerdown", "keydown", "scroll"].forEach((ev) => addEventListener(ev, () => { if (!locked) resetIdle(); }, { passive: true }));
acts["lock-now"] = showLock;
$("#lock-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#lock-error");
  try {
    if (await checkPasscode($("#lock-pass").value, app.state.lock)) { err.hidden = true; hideLock(); }
    else { err.textContent = "Wrong passcode."; err.hidden = false; $("#lock-pass").select(); }
  } catch (x) { err.textContent = x.message; err.hidden = false; }
});

/* ------------------------------------------------------------------- events */
document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) { e.preventDefault(); location.hash = "#/" + go.dataset.go; return; }
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const fn = acts[el.dataset.act];
  if (fn) { if (el.tagName === "A") e.preventDefault(); fn(el, e); }
});
document.addEventListener("submit", (e) => {
  const f = e.target.closest("form[data-submit]");
  if (!f) return;
  e.preventDefault();
  const fn = forms[f.dataset.submit];
  if (fn) fn(f, e);
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-change]");
  if (el && changes[el.dataset.change]) changes[el.dataset.change](el, e);
});
document.addEventListener("input", (e) => {
  const el = e.target.closest("[data-input]");
  if (el && inputs[el.dataset.input]) inputs[el.dataset.input](el, e);
});
document.addEventListener("keydown", (e) => {
  if (locked || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (["input", "textarea", "select"].includes(tag) || $("#modal").open) return;
  if (e.key === "n" && app.state.accounts.length) { e.preventDefault(); openTxnForm(null); }
});
window.addEventListener("hashchange", () => { route(); render(); });
$("#fab").addEventListener("click", () => openTxnForm(null));
$("#theme-btn").addEventListener("click", () => {
  const order = ["auto", "light", "dark"], s = app.state.settings;
  s.theme = order[(order.indexOf(s.theme) + 1) % 3];
  toast(`Theme: ${s.theme === "auto" ? "match my device" : s.theme}`, { ms: 1800 });
  commit();
});
$("#lock-btn").addEventListener("click", showLock);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);


/* --------------------------------------------------------------------- boot */
(async function boot() {
  wireModal();
  app.state = await loadState();
  route();
  applyTheme();
  if (app.state.lock) showLock(); else { render(); resetIdle(); }
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* offline mode is optional */ });
  }
  window.__budgetApp = app; // handy for tests; holds no extra data
})();

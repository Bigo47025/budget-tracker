import { app, fmt, commit, save, newId, snapshot, restore, catLabel, runRecurring } from "./core.js";
import { acts, forms, changes, esc, openModal, closeModal, toast, $, $$, download, val, options } from "./ui.js";
import { buildSample } from "./sample.js";
import { normalizeState, emptyState, wipeState, backend, hashPasscode, checkPasscode } from "./store.js";
import { transactionsCSV } from "./view-transactions.js";
import { parseAmount } from "./money.js";
import { dayLabel } from "./dates.js";

export let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; const b = $("#install-btn"); if (b) b.hidden = false; });

export function renderSettings() {
  const s = app.state;
  const lastBackup = s.settings.lastBackup;
  const stale = s.transactions.length && (!lastBackup || (Date.now() - Date.parse(lastBackup)) / 86400000 > 30);
  return `
  <h2>Settings &amp; data</h2>
  <section class="card">
    <h3>Where your data lives</h3>
    <p>Everything is stored in <b>${esc(backend.name)}</b> inside this browser, on this device. There is no account, no server and no tracking, and the app makes no network requests for your data. Clearing your browser’s site data erases it, so keep a backup.</p>
    <div class="row gap wrap">
      <button class="btn primary" data-act="backup-json">Download JSON backup</button>
      <button class="btn" data-act="restore-open">Restore from backup…</button>
      <button class="btn" data-act="export-txn-all">Export all transactions (CSV)</button>
      <button class="btn" data-act="import-csv">Import CSV…</button>
      <button class="btn" data-act="persist">Ask browser to keep my data</button>
    </div>
    <p class="${stale ? "warnc" : "muted"} small">${lastBackup ? `Last backup: ${esc(dayLabel(lastBackup.slice(0, 10)))}.` : "You have not made a backup yet."}${stale ? " Time for a fresh one." : ""}</p>
    <input type="file" id="restore-file" accept=".json,application/json" hidden data-change="restore-file">
  </section>
  <section class="card">
    <h3>Preferences</h3>
    <div class="form-grid">
      <label>Theme<select data-change="pref" name="theme">${options([["auto", "Match my device"], ["light", "Light"], ["dark", "Dark"]], s.settings.theme)}</select></label>
      <label>Currency symbol<input data-change="pref" name="currency" maxlength="3" value="${esc(s.settings.currency)}"></label>
      <label class="check wide2"><input type="checkbox" data-change="pref" name="forecastEveryday"${s.settings.forecastEveryday ? " checked" : ""}> Include a daily allowance for everyday spending in the cash-flow forecast</label>
    </div>
    <p><button class="btn" id="install-btn" data-act="install" ${deferredInstall ? "" : "hidden"}>Install as an app</button> <span class="muted small">Works offline once installed or visited. On iPhone use Share → Add to Home Screen.</span></p>
  </section>
  <section class="card">
    <h3>Passcode lock <span class="chip">basic</span></h3>
    <p>${s.lock ? "A passcode is set. The app asks for it when it opens and after you are idle." : "Optionally hide the app behind a passcode on this device."}</p>
    <div class="row gap wrap">${s.lock ? `<button class="btn" data-act="lock-now">Lock now</button><button class="btn" data-act="lock-change">Change passcode</button><button class="btn danger" data-act="lock-remove">Remove passcode</button>` : `<button class="btn" data-act="lock-set">Set a passcode</button>`}</div>
    ${s.lock ? `<label class="inline">Auto-lock after <select data-change="pref" name="autoLock">${options([["0", "never"], ["1", "1 minute"], ["5", "5 minutes"], ["15", "15 minutes"]], String(s.settings.autoLock ?? 5))}</select> idle</label>` : ""}
    <p class="muted small"><b>Be aware:</b> this is a screen lock, not encryption. It keeps casual snoopers out of the app, but the data in your browser is not encrypted and someone with technical access to this device could still read it. For real protection use your device’s own login and disk encryption. There is no recovery: if you forget the passcode you must clear this site’s data (or restore from a backup).</p>
  </section>
  <section class="card">
    <div class="row between wrap"><h3>Categories</h3><button class="btn small" data-act="cat-manage">Manage categories</button></div>
    <p class="muted small">${s.categories.filter((c) => !c.parentId).length} categories with ${s.categories.filter((c) => c.parentId).length} subcategories. Rename, add or remove them, and move spending between them.</p>
  </section>
  <section class="card">
    <h3>Sample data &amp; reset</h3>
    <p>Load clearly invented demo data to try every feature, or erase everything on this device.</p>
    <div class="row gap wrap"><button class="btn" data-act="load-sample">Load sample data</button><button class="btn danger" data-act="wipe">Erase all my data</button></div>
  </section>
  <section class="card"><h3>About</h3><p>Budget Tracker is free and open source (MIT). No ads, no tracking, no paid services. <a href="https://github.com/Bigo47025/budget-tracker" target="_blank" rel="noopener">Source on GitHub</a>. Planning tool only; not financial advice.</p></section>`;
}

/* ---------------------------------------------------------------- backups */
acts["backup-json"] = () => {
  app.state.settings.lastBackup = new Date().toISOString();
  save();
  download(`budget-tracker-backup-${app.today}.json`, JSON.stringify(app.state, null, 2), "application/json");
  toast("Backup downloaded. Keep the file somewhere safe.");
  app.render();
};
acts["export-txn-all"] = () => { download(`transactions-${app.today}.csv`, transactionsCSV(app.state.transactions), "text/csv"); toast(`Exported ${app.state.transactions.length} transactions.`); };
acts["restore-open"] = () => {
  let f = $("#restore-file");
  if (!f) { f = document.createElement("input"); f.type = "file"; f.id = "restore-file"; f.accept = ".json,application/json"; f.hidden = true; f.dataset.change = "restore-file"; document.body.appendChild(f); }
  f.click();
};
changes["restore-file"] = async (el) => {
  const file = el.files && el.files[0];
  el.value = "";
  if (!file) return;
  try {
    const next = normalizeState(JSON.parse(await file.text()));
    const has = app.state.transactions.length || app.state.accounts.length;
    if (has && !confirm(`Restore this backup (${next.accounts.length} accounts, ${next.transactions.length} transactions)? It replaces what is in the app now.`)) return;
    const snap = snapshot();
    app.state = next;
    commit();
    toast("Backup restored.", { label: "Undo", onAction: () => restore(snap), ms: 9000 });
  } catch (e) { toast("Could not restore: " + e.message); }
};
acts.persist = async () => {
  if (navigator.storage && navigator.storage.persist) {
    const ok = await navigator.storage.persist();
    toast(ok ? "Done. Your browser will keep this data." : "Your browser did not agree. A backup is the safest option.");
  } else toast("This browser cannot do that. Make backups instead.");
};
acts.install = async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } };

acts["load-sample"] = () => {
  const s = app.state;
  if ((s.transactions.length || s.accounts.length) && !confirm("Replace what is in the app with the sample data? (Download a backup first if you want to keep yours.)")) return;
  const snap = snapshot();
  const keep = { theme: s.settings.theme, currency: s.settings.currency };
  const next = buildSample(app.today);
  next.settings = { ...next.settings, ...keep };
  next.lock = s.lock;
  app.state = next;
  location.hash = "#/dashboard";
  commit();
  toast("Sample data loaded. Everything in it is invented.", { label: "Undo", onAction: () => restore(snap), ms: 8000 });
};
acts.wipe = async () => {
  if (!confirm("Erase ALL data in this app on this device? This cannot be undone (download a backup first if unsure).")) return;
  const snap = snapshot();
  const keep = { theme: app.state.settings.theme };
  app.state = emptyState();
  app.state.settings.theme = keep.theme;
  await wipeState();
  location.hash = "#/dashboard";
  commit();
  toast("All data erased.", { label: "Undo", onAction: () => restore(snap), ms: 8000 });
};

changes.pref = (el) => {
  const st = app.state.settings;
  if (el.type === "checkbox") st[el.name] = el.checked;
  else if (el.name === "autoLock") st.autoLock = Number(el.value);
  else st[el.name] = el.value.trim() || "$";
  commit();
};

/* ----------------------------------------------------------------- lock */
function lockForm(title, withOld) {
  openModal(title, `<form data-submit="lock">
    ${withOld ? `<label>Current passcode<input type="password" name="old" autocomplete="off" required></label>` : ""}
    <label>New passcode (4 or more characters)<input type="password" name="pass" autocomplete="new-password" minlength="4" required></label>
    <label>Repeat it<input type="password" name="pass2" autocomplete="new-password" minlength="4" required></label>
    <p class="muted small">Basic screen lock only. Your data is not encrypted. There is no recovery if you forget it.</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="row gap modal-actions end"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Save passcode</button></div></form>`);
}
acts["lock-set"] = () => lockForm("Set a passcode", false);
acts["lock-change"] = () => lockForm("Change passcode", true);
forms.lock = async (form) => {
  const err = (m) => { const e = $(".form-error", form); e.textContent = m; e.hidden = false; };
  try {
    if (form.elements.old && !(await checkPasscode(val(form, "old"), app.state.lock))) return err("The current passcode is wrong.");
    if (val(form, "pass") !== val(form, "pass2")) return err("The two passcodes do not match.");
    app.state.lock = await hashPasscode(val(form, "pass"));
    if (app.state.settings.autoLock === undefined) app.state.settings.autoLock = 5;
    closeModal(); toast("Passcode saved."); commit();
  } catch (e) { err(e.message); }
};
acts["lock-remove"] = () => {
  openModal("Remove passcode", `<form data-submit="unlock-remove"><label>Enter your passcode to remove it<input type="password" name="old" required autocomplete="off"></label><p class="form-error" role="alert" hidden></p><div class="row gap modal-actions end"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn danger">Remove</button></div></form>`);
};
forms["unlock-remove"] = async (form) => {
  if (!(await checkPasscode(val(form, "old"), app.state.lock))) { const e = $(".form-error", form); e.textContent = "That passcode is wrong."; e.hidden = false; return; }
  app.state.lock = null; closeModal(); toast("Passcode removed."); commit();
};

/* ------------------------------------------------------------ categories */
export function openCategories() {
  const s = app.state;
  const rows = s.categories.filter((c) => !c.parentId).map((c) => {
    const subs = s.categories.filter((x) => x.parentId === c.id);
    return `<div class="cat-block"><div class="cat-row top"><b>${esc(c.name)}</b><span class="chip ${c.type === "income" ? "good" : ""}">${c.type}</span><span class="grow"></span>
      <button class="btn small" data-act="cat-edit" data-id="${esc(c.id)}">Edit</button><button class="btn small" data-act="cat-add-sub" data-id="${esc(c.id)}">+ Sub</button></div>
      ${subs.map((x) => `<div class="cat-row sub"><span>${esc(x.name)}</span><span class="grow"></span><button class="btn small" data-act="cat-edit" data-id="${esc(x.id)}">Edit</button></div>`).join("")}</div>`;
  }).join("");
  openModal("Categories", `<div class="cats">${rows}</div><div class="row gap modal-actions"><button class="btn primary" data-act="cat-add">+ New category</button><span class="grow"></span><button class="btn" data-act="close">Done</button></div>`, { wide: false });
}
acts["cat-manage"] = openCategories;
acts["cat-add"] = () => catForm(null, null);
acts["cat-add-sub"] = (el) => catForm(null, el.dataset.id);
acts["cat-edit"] = (el) => catForm(el.dataset.id, null);
function catForm(id, parentId) {
  const s = app.state;
  const c = id ? s.categories.find((x) => x.id === id) : null;
  const parent = c ? c.parentId : parentId;
  const hasSubs = c && s.categories.some((x) => x.parentId === c.id);
  openModal(c ? "Edit category" : parent ? "New subcategory" : "New category", `
  <form data-submit="cat"><input type="hidden" name="id" value="${esc(id || "")}"><input type="hidden" name="parent" value="${esc(parent || "")}">
    <label>Name<input name="name" required value="${esc(c ? c.name : "")}"></label>
    ${parent ? `<p class="muted small">Inside “${esc(s.categories.find((x) => x.id === parent).name)}”.</p>` : `<label>Type<select name="type" ${hasSubs ? "disabled" : ""}>${options([["expense", "Expense"], ["income", "Income"]], c ? c.type : "expense")}</select></label>`}
    <p class="form-error" role="alert" hidden></p>
    <div class="row between modal-actions">${c ? `<button type="button" class="btn danger" data-act="cat-delete" data-id="${esc(id)}">Delete…</button>` : "<span></span>"}<div class="row gap"><button type="button" class="btn" data-act="cat-back">Back</button><button class="btn primary">Save</button></div></div>
  </form>`);
}
acts["cat-back"] = () => openCategories();
forms.cat = (form) => {
  const s = app.state, id = val(form, "id"), parent = val(form, "parent") || null;
  const name = val(form, "name").trim();
  if (!name) return;
  if (id) {
    const c = s.categories.find((x) => x.id === id);
    c.name = name;
    if (!c.parentId && form.elements.type && !form.elements.type.disabled) c.type = val(form, "type");
  } else {
    const ptype = parent ? s.categories.find((x) => x.id === parent).type : val(form, "type");
    s.categories.push({ id: newId(), name, type: ptype, parentId: parent });
  }
  save(); app.render(); openCategories();
};
acts["cat-delete"] = (el) => {
  const s = app.state, c = s.categories.find((x) => x.id === el.dataset.id);
  const ids = new Set([c.id, ...s.categories.filter((x) => x.parentId === c.id).map((x) => x.id)]);
  const used = s.transactions.filter((t) => (t.categoryId && ids.has(t.categoryId)) || (t.splits || []).some((l) => ids.has(l.categoryId))).length;
  const targets = s.categories.filter((x) => !ids.has(x.id) && x.type === c.type);
  openModal(`Delete “${c.name}”`, `<form data-submit="cat-delete"><input type="hidden" name="id" value="${esc(c.id)}">
    <p>${used ? `${used} transaction${used === 1 ? " uses" : "s use"} this category${ids.size > 1 ? " or its subcategories" : ""}. Move them to:` : "No transactions use it."}</p>
    ${used ? `<label>Move to<select name="to"><option value="">Uncategorized</option>${targets.map((x) => `<option value="${esc(x.id)}">${esc(catLabel(x.id))}</option>`).join("")}</select></label>` : ""}
    <div class="row gap modal-actions end"><button type="button" class="btn" data-act="cat-back">Cancel</button><button class="btn danger">Delete category</button></div></form>`);
};
forms["cat-delete"] = (form) => {
  const s = app.state, id = val(form, "id"), to = val(form, "to") || null;
  const snap = snapshot();
  const ids = new Set([id, ...s.categories.filter((x) => x.parentId === id).map((x) => x.id)]);
  const mv = (cid) => (cid && ids.has(cid) ? to : cid);
  for (const t of s.transactions) { t.categoryId = mv(t.categoryId); if (t.splits) for (const l of t.splits) l.categoryId = mv(l.categoryId); }
  for (const r of s.recurring) r.categoryId = mv(r.categoryId);
  for (const k of ids) delete s.budgets[k];
  s.categories = s.categories.filter((x) => !ids.has(x.id));
  commit(); openCategories();
  toast("Category deleted.", { label: "Undo", onAction: () => restore(snap), ms: 8000 });
};

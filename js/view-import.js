import { app, fmt, commit, newId, snapshot, restore } from "./core.js";
import { acts, changes, esc, openModal, setModalBody, closeModal, toast, $, options } from "./ui.js";
import { parseCSV, guessMapping, mappingFromPreset, mapRows, findDuplicates, PRESETS } from "./csv.js";
import { dayLabel } from "./dates.js";

let st = null;
const FIELDS = [["date", "Date *"], ["description", "Description / payee"], ["amount", "Amount (one column)"], ["debit", "Debit / outflow"], ["credit", "Credit / inflow"], ["category", "Category"], ["notes", "Notes / memo"]];

acts["import-csv"] = () => {
  if (!app.state.accounts.length) { toast("Add an account first, then import into it."); return acts["account-new"](); }
  st = { rows: null, headers: [], hasHeader: true, preset: "generic", map: null, dateFormat: "auto", invert: false, skipDup: true, accountId: app.filters.account || app.state.accounts.find((a) => !a.closed).id, text: "" };
  openModal("Import transactions from CSV", start(), { wide: true });
};

function start() {
  return `<div class="import">
    <p>Pick a CSV file exported from your bank or card (usually under “Download transactions”). The file is read in your browser and never uploaded.</p>
    <label class="drop"><input type="file" accept=".csv,.txt,text/csv" data-change="csv-file"><span>Choose a CSV file</span></label>
    <details><summary>Or paste CSV text</summary><textarea id="csv-paste" rows="6" placeholder="Date,Description,Amount&#10;2026-03-01,Coffee,-4.50"></textarea><button class="btn small" data-act="csv-paste">Use pasted text</button></details>
    <p class="muted small">Works with typical bank formats: a single Amount column, or separate Debit and Credit columns. You will map the columns and preview the result before anything is saved.</p></div>`;
}

changes["csv-file"] = async (el) => {
  const f = el.files && el.files[0];
  if (!f) return;
  if (f.size > 20e6) return toast("That file is over 20 MB. Split it first.");
  load(await f.text());
};
acts["csv-paste"] = () => load($("#csv-paste").value);

function load(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) return toast("That does not look like a CSV with a header row and data.");
  st.text = text;
  st.all = rows;
  applyHeader();
  step2();
}
function applyHeader() {
  const looksData = (v) => /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(String(v).trim());
  const first = st.all[0];
  st.hasHeader = !first.some(looksData);
  st.headers = st.hasHeader ? first.map((h, i) => h.trim() || `Column ${i + 1}`) : first.map((_, i) => `Column ${i + 1}`);
  st.rows = st.hasHeader ? st.all.slice(1) : st.all;
  st.map = st.preset === "generic" ? guessMapping(st.headers) : mappingFromPreset(st.headers, st.preset);
  if (!st.hasHeader && st.map.date < 0) st.map = { date: 0, description: Math.min(1, first.length - 1), amount: first.length - 1, debit: -1, credit: -1, category: -1, notes: -1 };
}

function analyse() {
  const { drafts, errors } = mapRows(st.rows, st.map, { dateFormat: st.dateFormat, invert: st.invert });
  const existing = app.state.transactions.filter((t) => t.accountId === st.accountId);
  const dup = findDuplicates(existing, st.accountId, drafts);
  return { drafts, errors, dup };
}

function step2() {
  const { drafts, errors, dup } = analyse();
  const fresh = drafts.filter((_, i) => !dup[i]).length;
  const sel = (key) => `<select data-change="csv-map" data-key="${key}"><option value="-1">(none)</option>${st.headers.map((h, i) => `<option value="${i}"${st.map[key] === i ? " selected" : ""}>${esc(h)}</option>`).join("")}</select>`;
  setModalBody(`<div class="import">
    <div class="form-grid">
      <label>Import into<select data-change="csv-opt" data-key="accountId">${options(app.state.accounts.map((a) => [a.id, a.name]), st.accountId)}</select></label>
      <label>Bank format<select data-change="csv-preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}"${k === st.preset ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</select></label>
      <label>Date format<select data-change="csv-opt" data-key="dateFormat">${options([["auto", "Auto (US month first)"], ["mdy", "Month / Day / Year"], ["dmy", "Day / Month / Year"], ["ymd", "Year-Month-Day"]], st.dateFormat)}</select></label>
      <label class="check"><input type="checkbox" data-change="csv-opt" data-key="hasHeader"${st.hasHeader ? " checked" : ""}> First row is a header</label>
    </div>
    <h4>Match your columns</h4>
    <div class="map-grid">${FIELDS.map(([k, l]) => `<label>${l}${sel(k)}</label>`).join("")}</div>
    <div class="row gap wrap">
      <label class="check"><input type="checkbox" data-change="csv-opt" data-key="invert"${st.invert ? " checked" : ""}> Flip signs <small class="muted">(some card exports list purchases as positive)</small></label>
      <label class="check"><input type="checkbox" data-change="csv-opt" data-key="skipDup"${st.skipDup ? " checked" : ""}> Skip rows already in this account</label>
    </div>
    <h4>Preview <small class="muted">${drafts.length} readable rows · ${fresh} new · ${drafts.length - fresh} possible duplicates · ${errors.length} skipped</small></h4>
    <div class="tablewrap"><table class="rep"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="r">Amount</th><th></th></tr></thead><tbody>${drafts.slice(0, 8).map((d, i) => `<tr class="${dup[i] ? "dup" : ""}"><td>${esc(dayLabel(d.date))}</td><td>${esc(d.payee)}</td><td>${esc(d.categoryName || "")}</td><td class="r ${d.amount < 0 ? "neg" : "pos"}">${fmt(d.amount)}</td><td>${dup[i] ? `<span class="chip warn">duplicate</span>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">No rows can be read yet. Check the date and amount columns.</td></tr>`}</tbody></table></div>
    ${errors.length ? `<details><summary>${errors.length} rows skipped</summary><ul class="small">${errors.slice(0, 10).map((e) => `<li>Line ${e.line}: ${esc(e.reason)}</li>`).join("")}</ul></details>` : ""}
    <div class="row between modal-actions"><button class="btn" data-act="import-csv">Start over</button><div class="row gap"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="csv-go" ${fresh || (!st.skipDup && drafts.length) ? "" : "disabled"}>Import ${st.skipDup ? fresh : drafts.length} transactions</button></div></div>
  </div>`);
}

changes["csv-map"] = (el) => { st.map[el.dataset.key] = Number(el.value); step2(); };
changes["csv-preset"] = (el) => { st.preset = el.value; st.map = st.preset === "generic" ? guessMapping(st.headers) : mappingFromPreset(st.headers, st.preset); step2(); };
changes["csv-opt"] = (el) => {
  const k = el.dataset.key;
  st[k] = el.type === "checkbox" ? el.checked : el.value;
  if (k === "hasHeader") { const keepPreset = st.preset; applyHeaderFlag(); st.preset = keepPreset; }
  step2();
};
function applyHeaderFlag() {
  const first = st.all[0];
  st.headers = st.hasHeader ? first.map((h, i) => h.trim() || `Column ${i + 1}`) : first.map((_, i) => `Column ${i + 1}`);
  st.rows = st.hasHeader ? st.all.slice(1) : st.all;
  st.map = st.hasHeader ? guessMapping(st.headers) : { date: 0, description: Math.min(1, first.length - 1), amount: first.length - 1, debit: -1, credit: -1, category: -1, notes: -1 };
}

acts["csv-go"] = () => {
  const s = app.state;
  const { drafts, dup } = analyse();
  const names = new Map();
  for (const c of s.categories) names.set(c.name.toLowerCase(), c.id);
  const byPayee = new Map();
  for (const t of s.transactions) if (t.categoryId && t.payee && !t.transferId) byPayee.set(t.payee.toLowerCase(), t.categoryId);
  const snap = snapshot();
  let n = 0;
  drafts.forEach((d, i) => {
    if (st.skipDup && dup[i]) return;
    let categoryId = d.categoryName ? names.get(d.categoryName.toLowerCase()) || null : null;
    if (!categoryId) categoryId = byPayee.get(d.payee.toLowerCase()) || null;
    s.transactions.push({ id: newId(), date: d.date, accountId: st.accountId, amount: d.amount, payee: d.payee, categoryId, tags: ["imported"], notes: d.notes || "", cleared: true });
    n++;
  });
  closeModal();
  commit();
  toast(`Imported ${n} transaction${n === 1 ? "" : "s"}. Review the “imported” tag to categorize them.`, { label: "Undo", onAction: () => restore(snap), ms: 10000 });
};

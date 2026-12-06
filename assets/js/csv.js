// CSV parsing, column mapping for typical bank exports, and CSV writing. No dependencies.
import { parseAmount } from "./money.js";
import { toISO, daysInMonth } from "./dates.js";

export function detectDelimiter(text) {
  const first = text.split(/\r?\n/).find((l) => l.trim()) || "";
  const counts = [",", ";", "\t", "|"].map((d) => [d, (first.match(new RegExp(d === "|" ? "\\|" : d, "g")) || []).length]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/** RFC 4180 parser: quoted fields, doubled quotes, newlines inside quotes, BOM, any of , ; tab |. */
export function parseCSV(text, delimiter) {
  text = String(text).replace(/^\uFEFF/, "");
  const d = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"' && field === "") inQ = true;
    else if (c === d) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export function toCSV(rows) {
  return rows.map((r) => r.map((v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r;]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\r\n") + "\r\n";
}

/* --------------------------------------------------------------- date parsing */

/** format: "auto" | "ymd" | "mdy" | "dmy". Two-digit years become 20xx. Returns "YYYY-MM-DD" or null. */
export function parseDate(input, format = "auto") {
  const s = String(input || "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  let y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) {
    let a = +m[1], b = +m[2]; y = +m[3];
    if (y < 100) y += 2000;
    if (format === "dmy") { d = a; mo = b; }
    else if (format === "mdy") { mo = a; d = b; }
    else if (a > 12) { d = a; mo = b; } // can only be day-first
    else { mo = a; d = b; }              // ambiguous: assume US month-first
  } else if ((m = s.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/))) {
    mo = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[1].toLowerCase()) / 3 + 1; d = +m[2]; y = +m[3];
    if (!Number.isInteger(mo)) return null;
  } else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return toISO(y, mo, d);
}

/* ------------------------------------------------------------ column mapping */

const GUESS = {
  date: /^(transaction )?date$|^posted( date)?$|^post date$|^booking date$/i,
  description: /^(description|payee|merchant|name|memo|details|narrative|original description)$/i,
  amount: /^(amount|transaction amount|value)$/i,
  debit: /^(debit|withdrawal|withdrawals|outflow|money out|paid out)$/i,
  credit: /^(credit|deposit|deposits|inflow|money in|paid in)$/i,
  category: /^category$/i,
  notes: /^(notes?|memo)$/i
};

export const PRESETS = {
  generic: { label: "Auto-detect from headers" },
  chase: { label: "Credit card export (Date, Description, Category, Type, Amount)", map: { date: "Transaction Date", description: "Description", amount: "Amount", category: "Category", notes: "Memo" } },
  twoColumn: { label: "Separate Debit / Credit columns", map: { date: "Date", description: "Description", debit: "Debit", credit: "Credit" } },
  ynab: { label: "Budget-app export (Payee, Outflow, Inflow)", map: { date: "Date", description: "Payee", category: "Category", notes: "Memo", debit: "Outflow", credit: "Inflow" } }
};

/** Suggest which column holds which field, by looking at the header names. Returns indexes or -1. */
export function guessMapping(headers) {
  const map = { date: -1, description: -1, amount: -1, debit: -1, credit: -1, category: -1, notes: -1 };
  const used = new Set();
  const order = ["date", "amount", "debit", "credit", "category", "description", "notes"];
  for (const key of order) {
    const i = headers.findIndex((h, idx) => !used.has(idx) && GUESS[key].test(String(h).trim()));
    if (i >= 0) { map[key] = i; used.add(i); }
  }
  if (map.date < 0) { const i = headers.findIndex((h) => /date/i.test(h)); if (i >= 0) map.date = i; }
  if (map.description < 0) { const i = headers.findIndex((h, idx) => !used.has(idx) && /desc|payee|merchant|name|memo/i.test(h)); if (i >= 0) map.description = i; }
  return map;
}

export function mappingFromPreset(headers, presetKey) {
  const p = PRESETS[presetKey];
  if (!p || !p.map) return guessMapping(headers);
  const find = (name) => headers.findIndex((h) => String(h).trim().toLowerCase() === name.toLowerCase());
  const out = { date: -1, description: -1, amount: -1, debit: -1, credit: -1, category: -1, notes: -1 };
  for (const [k, v] of Object.entries(p.map)) out[k] = find(v);
  return out;
}

/**
 * Turn parsed CSV rows (after the header) into transaction drafts with the chosen mapping.
 * options: { dateFormat, invert (flip the sign: some credit-card exports list charges as positive) }.
 * Bad rows are reported in `errors` and skipped. Amount: negative = money out.
 */
export function mapRows(rows, map, options = {}) {
  const out = [], errors = [];
  rows.forEach((r, i) => {
    const line = i + 2;
    const date = parseDate(r[map.date], options.dateFormat || "auto");
    if (!date) { errors.push({ line, reason: "Unreadable date: " + JSON.stringify(r[map.date] ?? "") }); return; }
    let amount = null;
    if (map.amount >= 0 && String(r[map.amount] ?? "").trim() !== "") amount = parseAmount(r[map.amount]);
    else if (map.debit >= 0 || map.credit >= 0) {
      const debit = map.debit >= 0 ? parseAmount(r[map.debit]) : null;
      const credit = map.credit >= 0 ? parseAmount(r[map.credit]) : null;
      if (debit || credit) amount = (credit ? Math.abs(credit) : 0) - (debit ? Math.abs(debit) : 0);
    }
    if (amount === null) { errors.push({ line, reason: "No amount found" }); return; }
    if (options.invert) amount = -amount;
    out.push({
      date, amount,
      payee: String(r[map.description] ?? "").trim().replace(/\s+/g, " ") || "(no description)",
      categoryName: map.category >= 0 ? String(r[map.category] ?? "").trim() : "",
      notes: map.notes >= 0 && map.notes !== map.description ? String(r[map.notes] ?? "").trim() : ""
    });
  });
  return { drafts: out, errors };
}

/** Stable key used to skip rows that were already imported (same day, amount, description). */
export const dupKey = (accountId, t) => `${accountId}|${t.date}|${t.amount}|${String(t.payee).toLowerCase().replace(/\s+/g, " ").trim()}`;

export function findDuplicates(existing, accountId, drafts) {
  const seen = new Map();
  for (const t of existing) {
    const k = dupKey(t.accountId, t);
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  // identical rows within the same file are legitimate (two coffees): only flag as many as already exist
  return drafts.map((d) => {
    const k = dupKey(accountId, d);
    const n = seen.get(k) || 0;
    if (n > 0) { seen.set(k, n - 1); return true; }
    return false;
  });
}
